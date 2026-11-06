import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import WishlistModuleService from "../modules/wishlist/service"
import { WISHLIST_MODULE } from "../modules/wishlist"
import { WISHLIST_ITEM_TYPES, type WishlistItemType } from "../modules/wishlist/models/wishlist-item"
import { resolveBookOrigins, type BookOriginInfo, type OriginProduct } from "./book-origin"

/** Campos de producto que leen los filtros de publicación por canal. */
export type ChannelProduct = OriginProduct & { status?: string | null; sales_channels?: Array<{ id: string } | null> | null }

export const INTEREST_COUNT_TTL = 300
export const IMPORT_STAGE_CHANGED_EVENT = "wishlist.import_stage.changed"
export const interestCountKey = (channelId: string, productId: string) => `wl:ic:${channelId}:${productId}`
/** Bumped on every write, so a reader that counted before the write does not cache its stale number. */
export const interestCountVersionKey = (channelId: string, productId: string) => `wl:icv:${channelId}:${productId}`

export function isWishlistItemType(value: unknown): value is WishlistItemType {
  return typeof value === "string" && (WISHLIST_ITEM_TYPES as readonly string[]).includes(value)
}

/** A store request must come from exactly one storefront's publishable key. */
export function requestChannel(req: { publishable_key_context?: { sales_channel_ids?: string[] } }) {
  const id = req.publishable_key_context?.sales_channel_ids?.[0]
  if (!id) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Falta el canal de venta.")
  return id
}

export function productIdParam(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 255) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Selecciona un libro.")
  return value
}

export async function getOrCreateWishlist(service: WishlistModuleService, customerId: string, channelId: string) {
  const filter = { customer_id: customerId, sales_channel_id: channelId }
  let [wishlist] = await service.listWishlists(filter)
  if (!wishlist) {
    try { wishlist = await service.createWishlists(filter) }
    catch (error) {
      // Concurrent first additions may create the same customer's list.
      ;[wishlist] = await service.listWishlists(filter)
      if (!wishlist) throw error
    }
  }
  return wishlist
}

/** Idempotent per (list, book, type); a concurrent duplicate loses to the partial unique index. */
export async function ensureWishlistItem(service: WishlistModuleService, wishlistId: string, productId: string, type: WishlistItemType, notify = true) {
  const itemFilter = { wishlist_id: wishlistId, product_id: productId, type }
  const [existing] = await service.listWishlistItems(itemFilter)
  if (existing) return { item: existing, created: false }
  try { return { item: await service.createWishlistItems({ ...itemFilter, notify }), created: true } }
  catch (error) {
    const [item] = await service.listWishlistItems(itemFilter)
    if (!item) throw error
    return { item, created: false }
  }
}

async function invalidateInterestCount(scope: MedusaContainer, channelId: string, productId: string) {
  const cache = scope.resolve(Modules.CACHE)
  await cache.set(interestCountVersionKey(channelId, productId), `${Date.now()}:${Math.random()}`, INTEREST_COUNT_TTL)
  await cache.invalidate(interestCountKey(channelId, productId))
}

async function catalogProduct(scope: MedusaContainer, productId: string, channelId: string) {
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product", fields: ["id", "status", "metadata", "sales_channels.id"], filters: { id: productId },
  })
  const product = data[0]
  if (!product || product.status !== "published" || !product.sales_channels?.some(channel => channel?.id === channelId)) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Este libro no está disponible en el catálogo.")
  }
  return product
}

export async function addWishlistItem(scope: MedusaContainer, input: {
  customerId: string; channelId: string; productId: string; type: WishlistItemType; notify?: boolean
}) {
  const product = await catalogProduct(scope, input.productId, input.channelId)
  if (input.type === "interest") {
    const origin = (await resolveBookOrigins(scope, input.channelId, [product])).get(product.id)
    if (!origin?.interest) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Este libro no se trae por importación: puedes guardarlo para después.")
  }
  const service: WishlistModuleService = scope.resolve(WISHLIST_MODULE)
  const wishlist = await getOrCreateWishlist(service, input.customerId, input.channelId)
  const { item, created } = await ensureWishlistItem(service, wishlist.id, input.productId, input.type, input.notify ?? true)
  if (input.type !== "interest") return item
  if (created) await invalidateInterestCount(scope, input.channelId, input.productId)
  if (!created && input.notify !== undefined && item.notify !== input.notify) {
    return await service.updateWishlistItems({ id: item.id, notify: input.notify, ...(input.notify ? { notified_at: null } : {}) })
  }
  return item
}

export async function removeWishlistItem(scope: MedusaContainer, input: {
  customerId: string; channelId: string; productId: string; type: WishlistItemType
}) {
  const service: WishlistModuleService = scope.resolve(WISHLIST_MODULE)
  const [wishlist] = await service.listWishlists({ customer_id: input.customerId, sales_channel_id: input.channelId })
  const items = wishlist ? await service.listWishlistItems({ wishlist_id: wishlist.id, product_id: input.productId, type: input.type }) : []
  if (items.length) {
    await service.softDeleteWishlistItems(items.map(item => item.id))
    if (input.type === "interest") await invalidateInterestCount(scope, input.channelId, input.productId)
  }
  return { product_id: input.productId, type: input.type, deleted: true }
}

/** Turning the e-mail back on re-arms it: the reader is told again on the next arrival. */
export async function setInterestNotify(scope: MedusaContainer, input: {
  customerId: string; channelId: string; productId: string; notify: boolean
}) {
  const service: WishlistModuleService = scope.resolve(WISHLIST_MODULE)
  const [wishlist] = await service.listWishlists({ customer_id: input.customerId, sales_channel_id: input.channelId })
  const [item] = wishlist ? await service.listWishlistItems({ wishlist_id: wishlist.id, product_id: input.productId, type: "interest" }) : []
  if (!item) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Este libro no está en tu lista de interés.")
  if (item.notify === input.notify) return item
  return await service.updateWishlistItems({ id: item.id, notify: input.notify, ...(input.notify ? { notified_at: null } : {}) })
}

/** Distinct readers per book in one grouped query; each count is cached for five minutes. */
export async function countInterest(scope: MedusaContainer, channelId: string, productIds: string[]): Promise<Record<string, number>> {
  const ids = [...new Set(productIds)]
  const cache = scope.resolve(Modules.CACHE)
  const counts: Record<string, number> = {}
  const cached = await Promise.all(ids.map(id => cache.get<number>(interestCountKey(channelId, id))))
  const misses = ids.filter((id, index) => {
    if (typeof cached[index] === "number") counts[id] = cached[index] as number
    return typeof cached[index] !== "number"
  })
  if (!misses.length) return counts
  const versions = () => Promise.all(misses.map(id => cache.get<string>(interestCountVersionKey(channelId, id))))
  const before = await versions()
  const db = scope.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const rows: Array<{ product_id: string; count: string | number }> = await db("wishlist_item as i").join("wishlist as w", "w.id", "i.wishlist_id")
    .whereNull("i.deleted_at").whereNull("w.deleted_at").where("i.type", "interest").where("w.sales_channel_id", channelId)
    .whereIn("i.product_id", misses).select("i.product_id").countDistinct("w.customer_id as count").groupBy("i.product_id")
  const found = new Map(rows.map(row => [row.product_id, Number(row.count)]))
  const after = await versions()
  await Promise.all(misses.map((id, index) => {
    counts[id] = found.get(id) ?? 0
    // A write landed while counting: answer with this number but leave the cache to the next reader.
    if ((before[index] ?? null) !== (after[index] ?? null)) return
    return cache.set(interestCountKey(channelId, id), counts[id], INTEREST_COUNT_TTL)
  }))
  return counts
}

/** Public counts: zero for books that are not imported or not published in this store. */
export async function publicInterestCounts(scope: MedusaContainer, channelId: string, productIds: string[]): Promise<Record<string, number>> {
  const ids = [...new Set(productIds)]
  const counts: Record<string, number> = Object.fromEntries(ids.map(id => [id, 0]))
  if (!ids.length) return counts
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product", fields: ["id", "status", "metadata", "sales_channels.id"], filters: { id: ids },
  })
  const products = (data as ChannelProduct[]).filter((p) => p.status === "published" && p.sales_channels?.some((c) => c?.id === channelId))
  const origins = await resolveBookOrigins(scope, channelId, products)
  const imported = products.filter((p) => origins.get(p.id)?.origin === "import").map((p) => p.id as string)
  return { ...counts, ...(imported.length ? await countInterest(scope, channelId, imported) : {}) }
}

/** Public origins for the books of a page; unpublished or foreign books are left out. */
export async function publicBookOrigins(scope: MedusaContainer, channelId: string, productIds: string[]): Promise<Record<string, BookOriginInfo>> {
  const ids = [...new Set(productIds)]
  if (!ids.length) return {}
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product", fields: ["id", "status", "metadata", "sales_channels.id"], filters: { id: ids },
  })
  const products = (data as ChannelProduct[]).filter((p) => p.status === "published" && p.sales_channels?.some((c) => c?.id === channelId))
  return Object.fromEntries(await resolveBookOrigins(scope, channelId, products))
}
