import { randomUUID } from "node:crypto"
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { localSupplyIdentity, type LocalSupplySnapshot } from "../../../../workflows/inventory-book/local-supply-policy"
import { reconcileInventoryBookWorkflow } from "../../../../workflows/inventory-book"

// Authenticated ERP admin boundary. Absolute snapshots; never stock increments.
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = req.body as LocalSupplySnapshot
  let identity: ReturnType<typeof localSupplyIdentity>
  try { identity = localSupplyIdentity(body ?? {} as LocalSupplySnapshot) }
  catch (error) { res.status(422).json({ message: error instanceof Error ? error.message : "Snapshot local inválido." }); return }
  if (body.acknowledged_fulfilled_quantity === undefined) {
    res.status(422).json({ message: "Falta confirmación acumulada de entregas locales ERP." }); return
  }
  const db = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const installed = await db.raw(`SELECT COUNT(*)::int AS count, BOOL_AND(CASE WHEN tgname='literaria_local_stock_guard'
    THEN strpos(pg_get_functiondef(tgfoid),'local_fulfilled_quantity')>0 ELSE true END) AS version_ok FROM pg_trigger
    WHERE tgname IN ('literaria_local_reservation_guard','literaria_local_stock_guard') AND tgenabled='O' AND tgrelid IN ('inventory_level'::regclass,'reservation_item'::regclass)`)
  if (installed.rows[0]?.count !== 2 || installed.rows[0]?.version_ok !== true) {
    res.status(503).json({ message: "Inventario local pendiente de activar: falta protección de reservas en base de datos." }); return
  }
  const inventory = req.scope.resolve(Modules.INVENTORY) as any
  const locations = req.scope.resolve(Modules.STOCK_LOCATION) as any
  const location = await locations.retrieveStockLocation(body.location_id)
  if (location.metadata?.erpnext_warehouse !== body.warehouse || location.metadata?.supply_type !== "local") {
    res.status(422).json({ message: "La ubicación debe estar configurada para esta bodega local ERP." }); return
  }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: canonical } = await query.graph({ entity: "product_variant", filters: { sku: identity.isbn },
    fields: ["inventory_items.inventory.id"] })
  const baseId = canonical[0]?.inventory_items?.[0]?.inventory?.id
  if (!baseId) { res.status(409).json({ message: "Primero concilia el libro canónico desde ERP." }); return }
  let [item] = await inventory.listInventoryItems({ sku: identity.sku }, { take: 1 })
  if (item && (item.metadata?.supply_type !== "local" || item.metadata?.erpnext_item_code !== body.item_code ||
      item.metadata?.erpnext_warehouse !== body.warehouse)) {
    res.status(409).json({ message: "El inventario local existente pertenece a otra identidad o bodega." }); return
  }
  const levels = item ? await inventory.listInventoryLevels({ inventory_item_id: item.id }, { take: 1000 }) : []
  if (levels.some((level: any) => level.location_id !== body.location_id)) {
    res.status(409).json({ message: "El inventario local tiene otra ubicación; requiere conciliación explícita." }); return
  }
  if (levels.some((level: any) => Number(level.reserved_quantity ?? 0) > body.stocked_quantity)) {
    res.status(409).json({ message: "La cantidad no puede ser menor que las reservas locales." }); return
  }
  const metadata = { ...(item?.metadata ?? {}), ...identity.metadata,
    erpnext_local_location_id: body.location_id, erpnext_stocked_quantity: body.stocked_quantity,
    erpnext_local_price_cop: body.approved_price_cop, erpnext_updated_at: new Date().toISOString() }
  if (!item) item = await inventory.createInventoryItems({ sku: identity.sku, metadata })
  else await inventory.updateInventoryItems({ id: item.id, metadata })
  const level = { inventory_item_id: item.id, location_id: body.location_id, stocked_quantity: body.stocked_quantity,
    metadata: { ...(levels[0]?.metadata ?? {}), local_snapshot_revision: randomUUID(), local_acknowledged_fulfilled_quantity: body.acknowledged_fulfilled_quantity } }
  if (levels.length) await inventory.updateInventoryLevels(level)
  else await inventory.createInventoryLevels(level)
  // Re-evaluate canonical sources and aggregate availability after the local
  // quantity is persisted, so restocking can restore and exhaustion can withdraw.
  await reconcileInventoryBookWorkflow(req.scope).run({ input: { inventoryItemId: baseId } })
  const { result } = await reconcileInventoryBookWorkflow(req.scope).run({ input: { inventoryItemId: item.id } })
  res.json({ result })
}
