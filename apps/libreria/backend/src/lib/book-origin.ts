import type { IInventoryService, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { WISHLIST_MODULE } from "../modules/wishlist"
import type WishlistModuleService from "../modules/wishlist/service"
import type { ImportStage } from "../modules/wishlist/models/book-import-stage"
import { approvedLocalOffer } from "../workflows/inventory-book/local-availability"
import { bookstoreForChannel } from "./bookstore"

export type BookOrigin = "local" | "import"
/** `interest` says whether "Me interesa que lo traigan" may be offered for the book. */
export type BookOriginInfo = { origin: BookOrigin | null; stage: ImportStage | null; interest: boolean }
export type OriginProduct = { id: string; metadata?: Record<string, unknown> | null }

/** Precedence: Segundazo → arrived stage → real local offer → ERPNext import → nothing. */
export function bookOrigin(input: { segundazo: boolean; stage: ImportStage | null; localOffer: boolean; supplyOrigin: unknown }): BookOriginInfo {
  const { stage } = input
  if (input.segundazo) return { origin: null, stage, interest: false }
  // Arrived: "local" only once a real offer exists; until then the store shows "Ya llegó · disponible pronto".
  if (stage === "local") return { origin: input.localOffer ? "local" : "import", stage, interest: false }
  if (input.localOffer) return { origin: "local", stage, interest: false }
  if (input.supplyOrigin === "import") return { origin: "import", stage, interest: true }
  return { origin: null, stage, interest: false }
}

type LocalVariant = { sku?: string | null; product_id?: string | null; manage_inventory?: boolean; allow_backorder?: boolean
  prices?: Array<{ currency_code: string; amount: number }> | null; inventory_items?: Array<{ inventory?: { id?: string } | null } | null> | null }
type LocalItem = { id: string; sku?: string | null; metadata?: Record<string, unknown> | null }
type LocalLevel = { inventory_item_id: string; stocked_quantity?: unknown; reserved_quantity?: unknown }

/**
 * Same rule as hasAvailableLocalOffer, evaluated on prefetched records. A
 * storefront can only sell a local variant that exists on this very product, so
 * the "before the first variant" case of the reconciler does not count here.
 */
export function localOfferFromRecords(isbn: string, productId: string, variants: LocalVariant[], items: LocalItem[], levels: LocalLevel[]): boolean {
  const sku = `literaria-local-${isbn}`
  const variant = variants.find(v => v.sku === sku)
  const candidates = items.filter(item => item.sku === sku)
  if (!variant || variant.inventory_items?.length !== 1 || candidates.length !== 1) return false
  const item = candidates[0]
  if (variant.inventory_items[0]?.inventory?.id !== item.id) return false
  const cop = variant.prices?.filter(price => price.currency_code === "cop" && Number(price.amount) > 0) ?? []
  if (cop.length !== 1) return false
  const own = levels.filter(level => level.inventory_item_id === item.id)
  return approvedLocalOffer({ sameProduct: variant.product_id === productId,
    managed: Boolean(variant.manage_inventory), backorder: Boolean(variant.allow_backorder),
    localIdentity: item.metadata?.supply_type === "local" && item.metadata?.isbn === isbn,
    approval: item.metadata?.erpnext_local_approval, price: Number(cop[0].amount),
    stock: own.reduce((sum, level) => sum + Number(level.stocked_quantity ?? 0), 0),
    reserved: own.reduce((sum, level) => sum + Number(level.reserved_quantity ?? 0), 0) })
}

/** One query per source for the whole page instead of one per book. */
async function localOffers(scope: MedusaContainer, products: Array<{ id: string; isbn: string }>): Promise<Set<string>> {
  if (!products.length) return new Set()
  const skus = [...new Set(products.map(p => `literaria-local-${p.isbn}`))]
  const inventory: IInventoryService = scope.resolve(Modules.INVENTORY)
  const [{ data: variants }, items] = await Promise.all([
    scope.resolve(ContainerRegistrationKeys.QUERY).graph({ entity: "product_variant", filters: { sku: skus },
      fields: ["sku", "product_id", "manage_inventory", "allow_backorder", "prices.amount", "prices.currency_code", "inventory_items.inventory.id"] }),
    inventory.listInventoryItems({ sku: skus }, { take: skus.length * 2 }) as Promise<LocalItem[]>,
  ])
  const levels: LocalLevel[] = items.length ? await inventory.listInventoryLevels({ inventory_item_id: items.map(item => item.id) }, { take: 10_000 }) : []
  return new Set(products.filter(p => localOfferFromRecords(p.isbn, p.id, variants as LocalVariant[], items, levels)).map(p => p.id))
}

export async function resolveBookOrigins(scope: MedusaContainer, channelId: string, products: OriginProduct[]): Promise<Map<string, BookOriginInfo>> {
  const result = new Map<string, BookOriginInfo>()
  if (!products.length) return result
  const segundazo = bookstoreForChannel(channelId)?.id === "segundazo-libros"
  const service: WishlistModuleService = scope.resolve(WISHLIST_MODULE)
  const ids = [...new Set(products.map(p => p.id))]
  const stages = new Map((await service.listBookImportStages({ product_id: ids }, { take: ids.length })).map(s => [s.product_id, s.stage as ImportStage]))
  const local = segundazo ? new Set<string>() : await localOffers(scope, products.flatMap(p =>
    typeof p.metadata?.isbn === "string" && p.metadata.isbn ? [{ id: p.id, isbn: p.metadata.isbn }] : []))
  for (const p of products) {
    result.set(p.id, bookOrigin({ segundazo, stage: stages.get(p.id) ?? null, localOffer: local.has(p.id), supplyOrigin: p.metadata?.erpnext_supply_origin }))
  }
  return result
}
