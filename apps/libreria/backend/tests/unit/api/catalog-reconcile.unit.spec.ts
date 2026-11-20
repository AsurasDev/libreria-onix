import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { POST } from "../../../src/api/admin/catalog/reconcile/route"
import { reconcileInventoryBookWorkflow } from "../../../src/workflows/inventory-book"

jest.mock("../../../src/workflows/inventory-book", () => ({ reconcileInventoryBookWorkflow: jest.fn() }))

type ReconcileBody = { inventory_item_id?: string; isbn?: string }

function fixture(body: ReconcileBody) {
  const listInventoryItems = jest.fn().mockResolvedValue([{ id: "ii_from_isbn" }])
  const run = jest.fn().mockResolvedValue({ result: { productId: "prod_1" } })
  jest.mocked(reconcileInventoryBookWorkflow).mockReturnValue({ run } as never)
  const req = { body, scope: { resolve: (key: string) => key === Modules.INVENTORY ? { listInventoryItems } : undefined } } as unknown as MedusaRequest<ReconcileBody>
  const response = { status: jest.fn().mockReturnThis(), json: jest.fn() }
  return { req, res: response as unknown as MedusaResponse, response, listInventoryItems, run }
}

test("catalog reconciliation accepts a native id and returns the workflow result", async () => {
  const state = fixture({ inventory_item_id: "ii_direct" })
  await POST(state.req, state.res)
  expect(state.run).toHaveBeenCalledWith({ input: { inventoryItemId: "ii_direct" } })
  expect(state.response.status).toHaveBeenCalledWith(200)
  expect(state.response.json).toHaveBeenCalledWith({ result: { productId: "prod_1" } })
  expect(state.listInventoryItems).not.toHaveBeenCalled()
})

test("catalog reconciliation resolves a trimmed ISBN and rejects an absent item", async () => {
  const found = fixture({ isbn: " 9788433980830 " })
  await POST(found.req, found.res)
  expect(found.listInventoryItems).toHaveBeenCalledWith({ sku: "9788433980830" }, { take: 1 })
  expect(found.run).toHaveBeenCalledWith({ input: { inventoryItemId: "ii_from_isbn" } })

  const missing = fixture({ isbn: "9788433980830" })
  missing.listInventoryItems.mockResolvedValue([])
  await POST(missing.req, missing.res)
  expect(missing.response.status).toHaveBeenCalledWith(422)
  expect(missing.run).not.toHaveBeenCalled()
})
