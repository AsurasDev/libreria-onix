import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { reconcileInventoryBookWorkflow } from "../workflows/inventory-book"
import {
  isValidIsbn13,
  shouldReconcileCatalogInventoryItem,
  type CatalogSyncStatus,
} from "../workflows/inventory-book"

export default async function reconcilePendingBooks(container: MedusaContainer) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const inventory = container.resolve(Modules.INVENTORY) as any
  const { data: products } = (await query.graph({
    entity: "product",
    fields: ["metadata", "variants.sku"],
    filters: {},
    pagination: { take: 10_000 },
  })) as {
    data: Array<{
      metadata?: Record<string, unknown> | null
      variants?: Array<{ sku?: string | null }>
    }>
  }
  const productsByInventoryItemId = new Map(
    products
      .filter(
        (product) => typeof product.metadata?.inventory_item_id === "string"
      )
      .map((product) => [String(product.metadata!.inventory_item_id), product])
  )
  const productsByIsbn = new Map(
    products.flatMap((product) => {
      const metadataIsbn =
        typeof product.metadata?.isbn === "string" ? product.metadata.isbn : null
      const variantIsbns = (product.variants ?? [])
        .map((variant) => variant.sku)
        .filter((sku): sku is string => Boolean(sku && isValidIsbn13(sku)))
      return [...new Set([metadataIsbn, ...variantIsbns].filter(Boolean))].map(
        (isbn) => [String(isbn), product] as const
      )
    })
  )

  const items: Array<{
    id: string
    sku?: string | null
  }> = []
  const take = 500
  for (let skip = 0; ; skip += take) {
    const page = await inventory.listInventoryItems({}, { take, skip })
    items.push(...page)
    if (page.length < take) break
  }

  for (const item of items) {
    const isbn = item.sku?.trim() ?? ""
    if (!isValidIsbn13(isbn)) continue
    const product = productsByInventoryItemId.get(item.id) ?? productsByIsbn.get(isbn)
    const status = product?.metadata?.catalog_sync_status as
      | CatalogSyncStatus
      | undefined
    if (
      !shouldReconcileCatalogInventoryItem({
        sku: isbn,
        productExists: Boolean(product),
        productStatus: status,
      })
    ) {
      continue
    }
    await reconcileInventoryBookWorkflow(container).run({
      input: { inventoryItemId: item.id },
    })
  }
}

export const config = {
  name: "reconcile-pending-inventory-books",
  schedule: "*/5 * * * *",
}
