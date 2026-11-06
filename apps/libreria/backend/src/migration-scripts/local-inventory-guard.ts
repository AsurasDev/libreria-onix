import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

/** Install only after isolated PostgreSQL/Medusa concurrency tests pass.
 * No extension, stock values, or supplier inventory is changed by this script.
 */
export default async function localInventoryGuard({ container }: ExecArgs) {
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  await db.transaction(async trx => {
    await trx.raw(`CREATE OR REPLACE FUNCTION literaria_guard_local_reservation()
      RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE item_id text; place_id text; physical numeric; committed numeric;
      BEGIN
        item_id := NEW.inventory_item_id; place_id := NEW.location_id;
        IF NOT EXISTS (SELECT 1 FROM inventory_item WHERE id=item_id
          AND metadata->>'supply_type'='local' AND sku LIKE 'literaria-local-%') THEN RETURN NEW; END IF;
        IF TG_OP='UPDATE' AND (OLD.inventory_item_id IS DISTINCT FROM item_id OR OLD.location_id IS DISTINCT FROM place_id) THEN
          RAISE EXCEPTION 'Local reservations cannot move inventory or location' USING ERRCODE='23514';
        END IF;
        SELECT stocked_quantity INTO physical FROM inventory_level
          WHERE inventory_item_id=item_id AND location_id=place_id AND deleted_at IS NULL FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Missing local inventory level' USING ERRCODE='23514'; END IF;
        IF NEW.quantity<0 THEN RAISE EXCEPTION 'Negative local reservation' USING ERRCODE='23514'; END IF;
        -- Release/reduction must remain possible while native fulfillment removes
        -- several reservations after its stock adjustment.
        IF TG_OP='UPDATE' AND (NEW.deleted_at IS NOT NULL OR NEW.quantity<=OLD.quantity) THEN RETURN NEW; END IF;

        SELECT COALESCE(SUM(quantity),0) INTO committed FROM reservation_item
          WHERE inventory_item_id=item_id AND location_id=place_id AND deleted_at IS NULL AND id<>NEW.id;
        IF NEW.deleted_at IS NULL THEN committed := committed + NEW.quantity; END IF;
        IF NEW.quantity<0 OR committed>physical THEN
          RAISE EXCEPTION 'Insufficient local stock for reservations' USING ERRCODE='23514';
        END IF;
        RETURN NEW;
      END $$`)
    await trx.raw(`CREATE OR REPLACE FUNCTION literaria_guard_local_stock()
      RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE committed numeric; consumed numeric; acknowledged numeric;
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM inventory_item WHERE id=NEW.inventory_item_id
          AND metadata->>'supply_type'='local' AND sku LIKE 'literaria-local-%') THEN RETURN NEW; END IF;
        -- Native fulfillment decreases stock BEFORE releasing reservations.
        -- Apply this stock check only to explicit ERP snapshot revisions; native
        -- reservation writes are independently checked by the reservation guard.
        IF TG_OP='UPDATE' THEN
          consumed := COALESCE((OLD.metadata->>'local_fulfilled_quantity')::numeric,0);
          IF NEW.metadata->>'local_snapshot_revision' IS NOT DISTINCT FROM OLD.metadata->>'local_snapshot_revision' THEN
            -- Native fulfillment consumes before releasing reservations; its
            -- compensation restores quantity. Preserve this cumulative balance.
            consumed := GREATEST(0,consumed+OLD.stocked_quantity-NEW.stocked_quantity);
            NEW.metadata := jsonb_set(COALESCE(NEW.metadata,'{}'::jsonb),'{local_fulfilled_quantity}',to_jsonb(consumed),true);
            RETURN NEW;
          END IF;
        ELSE consumed := 0; END IF;
        acknowledged := COALESCE((NEW.metadata->>'local_acknowledged_fulfilled_quantity')::numeric,-1);
        IF acknowledged IS DISTINCT FROM consumed THEN
          RAISE EXCEPTION 'ERP has not acknowledged current local fulfillment balance' USING ERRCODE='23514';
        END IF;
        NEW.metadata := jsonb_set(COALESCE(NEW.metadata,'{}'::jsonb),'{local_fulfilled_quantity}',to_jsonb(consumed),true);
        SELECT COALESCE(SUM(quantity),0) INTO committed FROM reservation_item
          WHERE inventory_item_id=NEW.inventory_item_id AND location_id=NEW.location_id AND deleted_at IS NULL;
        IF NEW.stocked_quantity<0 OR NEW.stocked_quantity<committed OR NEW.stocked_quantity<NEW.reserved_quantity THEN
          RAISE EXCEPTION 'Local stock cannot be less than reservations' USING ERRCODE='23514';
        END IF;
        RETURN NEW;
      END $$`)
    await trx.raw('DROP TRIGGER IF EXISTS literaria_local_reservation_guard ON reservation_item')
    await trx.raw(`CREATE TRIGGER literaria_local_reservation_guard BEFORE INSERT OR UPDATE ON reservation_item
      FOR EACH ROW EXECUTE FUNCTION literaria_guard_local_reservation()`)
    await trx.raw('DROP TRIGGER IF EXISTS literaria_local_stock_guard ON inventory_level')
    await trx.raw(`CREATE TRIGGER literaria_local_stock_guard BEFORE INSERT OR UPDATE ON inventory_level
      FOR EACH ROW EXECUTE FUNCTION literaria_guard_local_stock()`)
  })
}
