import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { InventoryEvents, Modules } from "@medusajs/framework/utils"
import { isSnapshotEvent } from "../workflows/inventory-book/snapshot-events"
import { reconcileInventoryBookWorkflow } from "../workflows/inventory-book"

type InventoryEventData = {
  id?: string
  ids?: string[]
  inventory_item_id?: string
}

export default async function inventoryBookHandler({
  event: { data, name, metadata },
  container,
}: SubscriberArgs<InventoryEventData>) {
  // Only this request already awaits reconciliation. Other native events still run.
  if (isSnapshotEvent(metadata)) return
  const recordIds = [...new Set([data?.id, ...(data?.ids ?? [])].filter(Boolean))] as string[]
  const inventoryItemIds = new Set<string>()

  if (name === InventoryEvents.INVENTORY_LEVEL_UPDATED) {
    if (data?.inventory_item_id) inventoryItemIds.add(data.inventory_item_id)
    const inventory = container.resolve(Modules.INVENTORY)
    for (const levelId of recordIds) {
      const level = await inventory.retrieveInventoryLevel(levelId, {
        select: ["inventory_item_id"],
      })
      if (level.inventory_item_id) inventoryItemIds.add(level.inventory_item_id)
    }
  } else {
    for (const itemId of recordIds) inventoryItemIds.add(itemId)
  }

  for (const inventoryItemId of inventoryItemIds) {
    await reconcileInventoryBookWorkflow(container).run({
      input: { inventoryItemId },
    })
  }
}

export const config: SubscriberConfig = {
  event: [
    InventoryEvents.INVENTORY_ITEM_CREATED,
    InventoryEvents.INVENTORY_ITEM_UPDATED,
    InventoryEvents.INVENTORY_LEVEL_UPDATED,
  ],
  context: { subscriberId: "inventory-book-reconcile" },
}
