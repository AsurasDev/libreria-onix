import type { CatalogSyncStatus } from "./types"

export type InventoryLinkCategory = {
  id: string
  parentHandle?: string
  entityType?: string
}

export type CopPriceCandidate = {
  amount?: number | string | null
  currencyCode?: string | null
  createdAt?: string | Date | null
  updatedAt?: string | Date | null
  rules?: Array<{ attribute?: string | null; value?: string | null }>
}

const RETRYABLE: CatalogSyncStatus[] = [
  "pending",
  "awaiting_sources",
  "awaiting_price",
  "awaiting_availability",
  "error",
]

export function inventoryLinksToDismiss(
  linkedInventoryItemIds: string[],
  authorizedInventoryItemId: string
): string[] {
  return [...new Set(linkedInventoryItemIds)].filter(
    (id) => id !== authorizedInventoryItemId
  )
}

export function retainedCategoryIds(categories: InventoryLinkCategory[]): string[] {
  return categories
    .filter((category) => {
      const parent = category.parentHandle?.toLowerCase()
      const entity = category.entityType?.toLowerCase()
      return (
        parent !== "autores" &&
        parent !== "editoriales" &&
        entity !== "author" &&
        entity !== "publisher"
      )
    })
    .map((category) => category.id)
}

function timestamp(value: string | Date | null | undefined): number | null {
  if (!value) return null
  const parsed = new Date(value).getTime()
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * Un precio COP solo puede publicar un libro si fue creado o modificado después
 * de que el producto entró al ciclo inventario -> catálogo. Así, un COP legado
 * encontrado al adoptar un SKU existente queda en cuarentena hasta que el precio
 * sea revisado explícitamente en Medusa.
 */
export function hasPostInitializationColombiaCopPrice(input: {
  prices: CopPriceCandidate[]
  catalogInitializedAt?: unknown
  colombiaRegionIds: string[]
}): boolean {
  if (typeof input.catalogInitializedAt !== "string") return false
  const initializedAt = timestamp(input.catalogInitializedAt)
  if (initializedAt === null || input.colombiaRegionIds.length !== 1) return false

  const colombiaRegionIds = new Set(input.colombiaRegionIds)
  return input.prices.some((price) => {
    if (price.currencyCode?.toLowerCase() !== "cop") return false
    if (!(Number(price.amount) > 0)) return false

    const priceTimestamp = timestamp(price.updatedAt) ?? timestamp(price.createdAt)
    if (priceTimestamp === null || priceTimestamp <= initializedAt) return false

    const regionRules = (price.rules ?? []).filter(
      (rule) => rule.attribute === "region_id"
    )
    return (
      regionRules.length === 0 ||
      regionRules.every(
        (rule) => Boolean(rule.value) && colombiaRegionIds.has(String(rule.value))
      )
    )
  })
}

export function shouldReconcileCatalogInventoryItem(input: {
  sku?: string | null
  productStatus?: CatalogSyncStatus
  productExists: boolean
}): boolean {
  if (!/^\d{13}$/.test(input.sku ?? "")) return false
  if (!input.productExists) return true
  if (!input.productStatus) return true
  // Published products must also receive later edits and deactivation.
  return input.productStatus === "ready" || RETRYABLE.includes(input.productStatus)
}

/** ERP is the authority; missing data is never interpreted as availability. */
export function hasErpAvailability(metadata: Record<string, unknown>): boolean {
  const stock = Number(metadata.erpnext_stocked_quantity)
  const supplier = metadata.erpnext_supplier_available === true && Number(metadata.erpnext_lead_days) > 0
  if (metadata.erpnext_mode === "stock") return stock > 0
  if (metadata.erpnext_mode === "on_demand") return supplier
  if (metadata.erpnext_mode === "hybrid") return stock > 0 || supplier
  return false
}
