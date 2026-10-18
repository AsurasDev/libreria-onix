import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { updateProductVariantsWorkflow } from "@medusajs/medusa/core-flows"
import { reconcileInventoryBookWorkflow, requireIsbn13 } from "../../../../workflows/inventory-book"

// Authenticated native admin endpoint. The bridge has one writer and sends current
// snapshots, never arithmetic deltas that could be applied twice after a retry.
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const b = req.body as Record<string, any>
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
  const inventory = req.scope.resolve(Modules.INVENTORY) as any
  let [item] = await inventory.listInventoryItems({ sku: isbn }, { take: 1 })
  const metadata = {
    ...(item?.metadata ?? {}), erpnext_item_code: b.item_code,
    erpnext_original_price_reference: reference ?? null,
    erpnext_price_cop: b.approved_price, erpnext_price_approval: b.price_approval ?? null,
    erpnext_metadata_workflow: b.metadata_workflow === "publisher" ? "publisher" : null,
    erpnext_stocked_quantity: b.stocked_quantity,
    erpnext_supply_origin: b.supply_origin ?? "unknown",
    erpnext_mode: b.mode, erpnext_lead_days: b.lead_days,
    erpnext_supplier_available: b.supplier_available === true,
    erpnext_updated_at: new Date().toISOString(),
  }
  if (!item) item = await inventory.createInventoryItems({ sku: isbn, metadata })
  else await inventory.updateInventoryItems({ id: item.id, metadata })
  const [level] = await inventory.listInventoryLevels({ inventory_item_id: item.id, location_id: b.location_id }, { take: 1 })
  const values = { inventory_item_id: item.id, location_id: b.location_id, stocked_quantity: b.stocked_quantity }
  if (level) await inventory.updateInventoryLevels(values)
  else await inventory.createInventoryLevels(values)
  const { result } = await reconcileInventoryBookWorkflow(req.scope).run({ input: { inventoryItemId: item.id } })
  if (result.variantId) await updateProductVariantsWorkflow(req.scope).run({ input: { product_variants: [{
    id: result.variantId, manage_inventory: true,
    allow_backorder: b.mode !== "stock" && b.supplier_available === true && b.approved_price > 0,
  }] } })
  res.json({ result })
}
