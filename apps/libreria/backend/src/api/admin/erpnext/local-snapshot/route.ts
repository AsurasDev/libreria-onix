import { randomUUID } from "node:crypto"
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { ILockingModule, IInventoryService, IStockLocationService } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { localSupplyIdentity, type LocalSupplySnapshot } from "../../../../workflows/inventory-book/local-supply-policy"
import { reconcileInventoryBookWorkflow } from "../../../../workflows/inventory-book"
import { acceptsBookstore } from "../../../../lib/bookstore"

class SnapshotConflict extends Error {}
class UnlinkedLocalChannel extends Error {}

type LinkedChannel = { id: string }

// PostgreSQL guard rejections (literaria_guard_local_stock) surface as driver
// errors; translate them into an explicit conflict instead of a generic 500.
function guardConflict(error: unknown): string | null {
  const text = String((error as { message?: unknown } | null | undefined)?.message ?? error ?? "")
  if (text.includes("ERP has not acknowledged current local fulfillment balance")) {
    return "Snapshot local atrasado: Medusa registró entregas que ERP aún no confirma. Sincroniza pedidos y reintenta."
  }
  if (text.includes("Local stock cannot be less than reservations")) {
    return "La cantidad no puede ser menor que las reservas locales."
  }
  return null
}

// Authenticated ERP admin boundary. Absolute snapshots; never stock increments.
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = req.body as LocalSupplySnapshot
  let identity: ReturnType<typeof localSupplyIdentity>
  try { identity = localSupplyIdentity(body ?? {} as LocalSupplySnapshot) }
  catch (error) { res.status(422).json({ message: error instanceof Error ? error.message : "Snapshot local inválido." }); return }
  // Local stock (literaria-local-*) belongs to Literaria only.
  if (!acceptsBookstore("literaria")) {
    res.status(409).json({ code: "bookstore_mismatch", message: "Este backend no recibe existencias locales de Literaria." }); return
  }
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
  const inventory: IInventoryService = req.scope.resolve(Modules.INVENTORY)
  const locations: IStockLocationService = req.scope.resolve(Modules.STOCK_LOCATION)
  const locking: ILockingModule = req.scope.resolve(Modules.LOCKING)
  const location = await locations.retrieveStockLocation(body.location_id)
  if (location.metadata?.erpnext_warehouse !== body.warehouse || location.metadata?.supply_type !== "local") {
    res.status(422).json({ message: "La ubicación debe estar configurada para esta bodega local ERP." }); return
  }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: canonical } = await query.graph({ entity: "product_variant", filters: { sku: identity.isbn },
    fields: ["inventory_items.inventory.id"] })
  const baseId = canonical[0]?.inventory_items?.[0]?.inventory?.id
  if (!baseId) { res.status(409).json({ message: "Primero concilia el libro canónico desde ERP." }); return }

  try {
    // Serialize snapshots of the same local SKU (first creation, retries and
    // the variant attachment) so concurrent first snapshots converge on one
    // inventory item, level and variant.
    const result = await locking.execute([`literaria-local-snapshot:${identity.sku}`], async () => {
      // A canonical reconciliation replaces its sales-channel links in separate
      // transactions. Read authorization only after it releases the same inventory
      // lock, and serialize this guard with other local snapshots. Release this
      // nested lock before invoking the canonical workflow below (which reacquires it).
      await locking.execute([baseId], async () => {
        const { data: current } = await query.graph({ entity: "product_variant", filters: { sku: identity.isbn },
          fields: ["product.sales_channels.id"] })
        const { data: places } = await query.graph({ entity: "stock_location", fields: ["id", "sales_channels.id"], filters: { id: body.location_id } })
        const channels = (current[0]?.product?.sales_channels ?? []) as LinkedChannel[]
        if (!channels.length || channels.some((channel) => !((places[0]?.sales_channels ?? []) as LinkedChannel[]).some((linked) => linked.id === channel.id))) {
          throw new UnlinkedLocalChannel("Enlaza la ubicación local a los canales de venta del libro antes de publicar existencias.")
        }
      }, { timeout: 60 })
      let [item] = await inventory.listInventoryItems({ sku: identity.sku }, { take: 1 })
      if (item && (item.metadata?.supply_type !== "local" || item.metadata?.erpnext_item_code !== body.item_code ||
          item.metadata?.erpnext_warehouse !== body.warehouse)) {
        throw new SnapshotConflict("El inventario local existente pertenece a otra identidad o bodega.")
      }
      const metadata = (current: Record<string, unknown> | null | undefined) => ({ ...(current ?? {}), ...identity.metadata,
        erpnext_local_location_id: body.location_id, erpnext_stocked_quantity: body.stocked_quantity,
        erpnext_local_price_cop: body.approved_price_cop, erpnext_updated_at: new Date().toISOString() })
      const created = !item
      if (created) item = await inventory.createInventoryItems({ sku: identity.sku, metadata: metadata(null) })
      // Same lock key as Medusa's reservation and fulfillment steps. Native
      // adjustments read-modify-write stocked_quantity; without this lock a
      // fulfillment could overwrite an accepted snapshot and inflate the
      // cumulative fulfillment counter kept by the database guard.
      try {
        await locking.execute([item.id], async () => {
          const levels = await inventory.listInventoryLevels({ inventory_item_id: item.id }, { take: 1000 })
          if (levels.some((level) => level.location_id !== body.location_id)) {
            throw new SnapshotConflict("El inventario local tiene otra ubicación; requiere conciliación explícita.")
          }
          if (levels.some((level) => Number(level.reserved_quantity ?? 0) > body.stocked_quantity)) {
            throw new SnapshotConflict("La cantidad no puede ser menor que las reservas locales.")
          }
          const level = { inventory_item_id: item.id, location_id: body.location_id, stocked_quantity: body.stocked_quantity,
            metadata: { ...(levels[0]?.metadata ?? {}), local_snapshot_revision: randomUUID(),
              local_acknowledged_fulfilled_quantity: body.acknowledged_fulfilled_quantity } }
          if (levels.length) await inventory.updateInventoryLevels(level)
          else await inventory.createInventoryLevels(level)
        }, { timeout: 15 })
      } catch (error) {
        // Never leave a new local identity without its accepted quantity.
        if (created) await inventory.deleteInventoryItems([item.id]).catch(() => undefined)
        throw error
      }
      // Quantity/price metadata is written only after the guard accepted the
      // level, so a rejected (stale) snapshot leaves no partial application.
      if (!created) await inventory.updateInventoryItems({ id: item.id, metadata: metadata(item.metadata) })
      // Re-evaluate canonical sources and aggregate availability after the local
      // quantity is persisted, so restocking can restore and exhaustion can withdraw.
      await reconcileInventoryBookWorkflow(req.scope).run({ input: { inventoryItemId: baseId } })
      const { result } = await reconcileInventoryBookWorkflow(req.scope).run({ input: { inventoryItemId: item.id } })
      return result
    }, { timeout: 60 })
    res.json({ result })
  } catch (error) {
    if (error instanceof UnlinkedLocalChannel) { res.status(422).json({ message: error.message }); return }
    if (error instanceof SnapshotConflict) { res.status(409).json({ message: error.message }); return }
    const conflict = guardConflict(error)
    if (conflict) { res.status(409).json({ message: conflict }); return }
    throw error
  }
}
