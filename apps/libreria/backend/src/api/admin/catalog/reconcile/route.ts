import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { IInventoryService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { reconcileInventoryBookWorkflow } from "../../../../workflows/inventory-book"

type ReconcileBody = { inventory_item_id?: string; isbn?: string }

export async function POST(
  req: MedusaRequest<ReconcileBody>,
  res: MedusaResponse
): Promise<void> {
  const body = req.body ?? {}
  let inventoryItemId = body.inventory_item_id

  if (!inventoryItemId && body.isbn) {
    const inventory: IInventoryService = req.scope.resolve(Modules.INVENTORY)
    const [item] = await inventory.listInventoryItems(
      { sku: body.isbn.trim() },
      { take: 1 }
    )
    inventoryItemId = item?.id
  }

  if (!inventoryItemId) {
    res.status(422).json({
      message: "Debe indicar inventory_item_id o un ISBN que exista en inventario.",
    })
    return
  }

  const { result } = await reconcileInventoryBookWorkflow(req.scope).run({
    input: { inventoryItemId },
  })
  res.status(200).json({ result })
}

