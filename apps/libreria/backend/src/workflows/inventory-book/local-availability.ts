import type { MedusaContainer } from "@medusajs/framework"
import type { IInventoryService } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

export function approvedLocalOffer(input: {
  sameProduct: boolean; managed: boolean; backorder: boolean; localIdentity: boolean
  approval: unknown; price: number; stock: number; reserved: number
}): boolean {
  return input.sameProduct && input.managed && !input.backorder && input.localIdentity &&
    typeof input.approval === "string" && input.approval.length > 0 &&
    Number.isFinite(input.price) && input.price > 0 && Number.isFinite(input.stock) &&
    Number.isFinite(input.reserved) && input.reserved >= 0 && input.stock > input.reserved
}

export async function hasAvailableLocalOffer(container: MedusaContainer, isbn: string, productId: string): Promise<boolean> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "product_variant", filters: { sku: `literaria-local-${isbn}` },
    fields: ["product_id", "manage_inventory", "allow_backorder", "prices.amount", "prices.currency_code", "inventory_items.inventory.id"] })
  const variant = data[0] as (typeof data)[number] & { prices?: Array<{ currency_code: string; amount: number }> }
  const inventory: IInventoryService = container.resolve(Modules.INVENTORY)
  if (variant && variant.inventory_items?.length !== 1) return false
  const candidates = await inventory.listInventoryItems({ sku: `literaria-local-${isbn}` }, { take: 2 })
  if (candidates.length !== 1) return false
  const item = candidates[0]
  if (variant && variant.inventory_items?.[0]?.inventory?.id !== item.id) return false
  const levels = await inventory.listInventoryLevels({ inventory_item_id: item.id }, { take: 1000 })
  const cop = variant?.prices?.filter(price => price.currency_code === "cop" && Number(price.amount) > 0) ?? []
  // Before the first variant exists, only the strictly validated native local
  // snapshot can supply an approved price. Bibliographic checks still run first.
  if (variant && cop.length !== 1) return false
  return approvedLocalOffer({ sameProduct: !variant || variant.product_id === productId,
    managed: variant ? variant.manage_inventory : true, backorder: variant ? variant.allow_backorder : false,
    localIdentity: item.sku === `literaria-local-${isbn}` && item.metadata?.supply_type === "local" && item.metadata?.isbn === isbn,
    approval: item.metadata?.erpnext_local_approval,
    price: variant ? Number(cop[0].amount) : Number(item.metadata?.erpnext_local_price_cop),
    stock: levels.reduce((sum: number, level) => sum + Number(level.stocked_quantity ?? 0), 0),
    reserved: levels.reduce((sum: number, level) => sum + Number(level.reserved_quantity ?? 0), 0) })
}
