import { MedusaContainer } from "@medusajs/framework"
import type { IInventoryService } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { inventoryBookIdentity, SEGUNDAZO } from "../workflows/inventory-book/secondhand"
import { acceptsBookstore } from "../lib/bookstore"
import { reconcileInventoryBookWorkflow } from "../workflows/inventory-book"
import {
  isValidIsbn13,
  shouldReconcileCatalogInventoryItem,
  type CatalogSyncStatus,
} from "../workflows/inventory-book"

export default async function reconcilePendingBooks(container: MedusaContainer) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const inventory: IInventoryService = container.resolve(Modules.INVENTORY)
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
      if (product.metadata?.bookstore_id === "filosofica" || product.metadata?.book_condition === "used" || product.metadata?.bookstore_id === "segundazo-libros") return []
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
    sku: string | null
    metadata?: Record<string, unknown> | null
  }> = []
  const take = 500
  for (let skip = 0; ; skip += take) {
    const page = await inventory.listInventoryItems({}, { take, skip })
    items.push(...(page as typeof items))
    if (page.length < take) break
  }

  // Older snapshots acknowledged native fetch interruptions as awaiting_sources.
  // Re-read those legacy failures before the existing refresh, with the same
  // workflow/source validation. Preserve every item's eligibility and ordering
  // within each group; do not promote incomplete content or manufacture data.
  const interruptedSource = (item: typeof items[number]) => {
    const metadata = productsByInventoryItemId.get(item.id)?.metadata
    return metadata?.catalog_sync_status === "awaiting_sources" && metadata.catalog_sync_error === "fetch failed"
  }
  items.sort((a, b) => Number(interruptedSource(b)) - Number(interruptedSource(a)))
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const pass = { event: "catalog_reconciliation_pass", inventory_items: items.length,
    interrupted_source_reads: items.filter(interruptedSource).length }
  logger.info(JSON.stringify({ ...pass, state: "started" }))
  const reconcile = async (inventoryItemId: string) => {
    const { result } = await reconcileInventoryBookWorkflow(container).run({ input: { inventoryItemId } })
    if (result?.retryableSourceRead) {
      // This attempt returned a known source failure and released its lock. A
      // single delayed reconciliation is idempotent; an unknown write outcome
      // or thrown workflow error is never replayed here. Do not leave a newly
      // interrupted ready book waiting behind the rest of the full refresh.
      logger.info(JSON.stringify({ event: "catalog_reconciliation_source_retry", inventory_item_id: inventoryItemId,
        isbn: result.isbn, delay_ms: 30_000 }))
      await new Promise(resolve => setTimeout(resolve, 30_000))
      await reconcileInventoryBookWorkflow(container).run({ input: { inventoryItemId } })
    }
  }
  for (const item of items) {
    let identity
    try { identity = inventoryBookIdentity(item) } catch { continue }
    // A dedicated backend leaves another bookstore's leftover inventory alone:
    // its reconciliation would fail and stop the rest of this pass.
    if (!acceptsBookstore(identity.used ? SEGUNDAZO : identity.bookstoreId ?? "literaria")) continue
    const isbn = identity.isbn
    if (identity.used || identity.bookstoreId === "filosofica") {
      await reconcile(item.id)
      continue
    }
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
    await reconcile(item.id)
  }
  logger.info(JSON.stringify({ ...pass, state: "completed" }))
}

export const config = {
  name: "reconcile-pending-inventory-books",
  schedule: "*/5 * * * *",
}
