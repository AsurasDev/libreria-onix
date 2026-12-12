import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { IEventBusModuleService, IInventoryService } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { randomUUID } from "node:crypto"
import { withSnapshotEvents } from "../../../../workflows/inventory-book/snapshot-events"
import { commerceTrace } from "../../../../workflows/inventory-book/commerce-trace"
import { inventoryBookIdentity, secondhandPresentation, SEGUNDAZO } from "../../../../workflows/inventory-book/secondhand"
import { updateProductVariantsWorkflow } from "@medusajs/medusa/core-flows"
import { reconcileInventoryBookWorkflow, requireIsbn13 } from "../../../../workflows/inventory-book"
import { acceptsBookstore } from "../../../../lib/bookstore"

// Campos del snapshot que envía el puente ERPNext; llegan sin validar y se comprueban abajo.
type ErpSnapshotBody = {
  isbn?: string | null
  item_code?: string
  location_id?: string
  stocked_quantity: number
  mode: string
  approved_price: number
  price_approval?: unknown
  supply_origin?: string
  lead_days: number
  original_price_reference?: {
    currency?: unknown
    amount: number
    cop_per_unit: number
    rate_date?: unknown
  } | null
  bookstore_id?: string
  book_condition?: string
  // Solo obligatorio para ejemplares usados; se comprueba con inventoryBookIdentity.
  sku: string
  condition_description?: unknown
  inventory_images?: unknown
  metadata_workflow?: unknown
  supplier_available?: unknown
}

// Authenticated native admin endpoint. The bridge has one writer and sends current
// snapshots, never arithmetic deltas that could be applied twice after a retry.
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const b = req.body as ErpSnapshotBody
  let isbn: string
  try { isbn = requireIsbn13(b.isbn) } catch { res.status(422).json({ message: "ISBN inválido" }); return }
  if (!b.item_code || !b.location_id || !Number.isFinite(b.stocked_quantity) || b.stocked_quantity < 0 ||
      !["stock", "on_demand", "hybrid"].includes(b.mode) ||
      (b.approved_price !== null && (!Number.isFinite(b.approved_price) || b.approved_price <= 0)) ||
      (b.supply_origin !== undefined && !["import", "domestic", "unknown"].includes(b.supply_origin)) ||
      !Number.isInteger(b.lead_days) || b.lead_days < 0) {
    res.status(422).json({ message: "Snapshot ERPNext inválido" }); return
  }
  const reference = b.original_price_reference
  if (reference != null && (reference.currency !== "EUR" ||
      !Number.isFinite(reference.amount) || reference.amount <= 0 ||
      !Number.isFinite(reference.cop_per_unit) || reference.cop_per_unit <= 0 ||
      typeof reference.rate_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(reference.rate_date))) {
    res.status(422).json({ message: "Referencia de precio original inválida" }); return
  }
  const used = b.bookstore_id === SEGUNDAZO || b.book_condition === "used" || String(b.sku ?? "").startsWith("segundazo-")
  const philosophical = b.bookstore_id === "filosofica" || String(b.sku ?? "").startsWith("filosofica-")
  const sku = used ? b.sku : philosophical ? `filosofica-${isbn}` : isbn
  // A dedicated backend must not create inventory for another bookstore's book.
  const target = used ? SEGUNDAZO : philosophical ? "filosofica" : "literaria"
  if (!acceptsBookstore(target)) {
    res.status(409).json({ code: "bookstore_mismatch", message: `Este backend no recibe libros de ${target}.` }); return
  }
  const copyMetadata = used ? { bookstore_id: b.bookstore_id, book_condition: b.book_condition,
    isbn, condition_description: b.condition_description, inventory_images: b.inventory_images,
    sale_price_cop: b.price_approval ? b.approved_price : null } : { bookstore_id: b.bookstore_id ?? "literaria", book_condition: b.book_condition ?? "new", isbn }
  try {
    const candidate = { id: "snapshot", sku, metadata: copyMetadata }
    inventoryBookIdentity(candidate)
    if (b.sku && b.sku !== sku) throw new Error("El SKU no corresponde al ISBN y librería indicados.")
    if (used) {
      secondhandPresentation(candidate)
      if (b.mode !== "stock" || !Number.isInteger(b.stocked_quantity) || b.stocked_quantity > 1) throw new Error("Un ejemplar usado requiere stock físico de cero o una unidad.")
    }
  } catch (error) { res.status(422).json({ message: error instanceof Error ? error.message : "Ejemplar inválido" }); return }
  const inventory: IInventoryService = req.scope.resolve(Modules.INVENTORY)
  const diagnosticTraceId = randomUUID()
  const trace = commerceTrace(req.scope.resolve(ContainerRegistrationKeys.LOGGER), { trace_id: diagnosticTraceId, isbn })
  const [item] = await trace("snapshot.inventory_lookup", () => inventory.listInventoryItems({ sku }, { take: 1 }))
  if (item?.metadata?.erpnext_item_code && item.metadata.erpnext_item_code !== b.item_code) {
    res.status(409).json({ message: "El SKU pertenece a otro artículo ERPNext." }); return
  }
  const metadata = {
    ...(item?.metadata ?? {}), ...copyMetadata, erpnext_item_code: b.item_code,
    erpnext_original_price_reference: reference ?? null,
    erpnext_price_cop: b.approved_price, erpnext_price_approval: b.price_approval ?? null,
    erpnext_metadata_workflow: b.metadata_workflow === "publisher" ? "publisher" : null,
    erpnext_stocked_quantity: b.stocked_quantity,
    erpnext_supply_origin: b.supply_origin ?? "unknown",
    erpnext_mode: b.mode, erpnext_lead_days: b.lead_days,
    erpnext_supplier_available: b.supplier_available === true,
    erpnext_updated_at: new Date().toISOString(),
  }
  const locationId = b.location_id
  const events: IEventBusModuleService = req.scope.resolve(Modules.EVENT_BUS)
  const result = await withSnapshotEvents(events, diagnosticTraceId, async context => {
    let currentItem = item
    if (!currentItem) currentItem = await trace("snapshot.inventory_write", () => inventory.createInventoryItems({ sku, metadata }, context))
    else await trace("snapshot.inventory_write", () => inventory.updateInventoryItems({ id: currentItem.id, metadata }, context))
    const [level] = await trace("snapshot.level_lookup", () => inventory.listInventoryLevels({ inventory_item_id: currentItem.id, location_id: b.location_id }, { take: 1 }))
    const values = { inventory_item_id: currentItem.id, location_id: locationId, stocked_quantity: b.stocked_quantity }
    if (level) await trace("snapshot.level_write", () => inventory.updateInventoryLevels(values, context))
    else await trace("snapshot.level_write", () => inventory.createInventoryLevels(values, context))
    const { result } = await trace("snapshot.reconcile", () => reconcileInventoryBookWorkflow(req.scope).run({ input: { inventoryItemId: currentItem.id } }))
    if (result.variantId) await trace("snapshot.variant_policy", () => updateProductVariantsWorkflow(req.scope).run({ input: { product_variants: [{
      id: result.variantId, manage_inventory: true,
      allow_backorder: !used && b.mode !== "stock" && b.supplier_available === true && b.approved_price > 0,
    }] } }))
    return result
  })
  // Source content can legitimately remain incomplete (200), but a transport
  // interruption is not an acknowledged publication attempt. The bridge keeps
  // its durable cursor here and repeats the same absolute, idempotent snapshot
  // on its next native poll. Its grouped events have already been released.
  if (result.retryableSourceRead) {
    res.status(503).json({ code: "catalog_sources_temporarily_unavailable", result })
    return
  }
  res.json({ result })
}
