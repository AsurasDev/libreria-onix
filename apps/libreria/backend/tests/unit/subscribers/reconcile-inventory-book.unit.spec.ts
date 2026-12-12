import { InventoryEvents, Modules } from "@medusajs/framework/utils"
import inventoryBookHandler from "../../../src/subscribers/reconcile-inventory-book"
import { reconcileInventoryBookWorkflow } from "../../../src/workflows/inventory-book"

jest.mock("../../../src/workflows/inventory-book", () => ({ reconcileInventoryBookWorkflow: jest.fn() }))

function fixture() {
  const retrieveInventoryLevel = jest.fn().mockImplementation(async (id: string) => ({ inventory_item_id: id === "level_a" ? "item_a" : "item_b" }))
  const run = jest.fn().mockResolvedValue({})
  const container = { resolve: (key: string) => key === Modules.INVENTORY ? { retrieveInventoryLevel } : undefined }
  jest.mocked(reconcileInventoryBookWorkflow).mockReturnValue({ run } as never)
  return { container, retrieveInventoryLevel, run }
}

test("item events reconcile each distinct inventory item once", async () => {
  const state = fixture()
  await inventoryBookHandler({
    event: { name: InventoryEvents.INVENTORY_ITEM_UPDATED, data: { id: "item_a", ids: ["item_a", "item_b"] } },
    container: state.container,
  } as never)
  expect(state.run.mock.calls.map(([call]) => call.input.inventoryItemId)).toEqual(["item_a", "item_b"])
  expect(state.retrieveInventoryLevel).not.toHaveBeenCalled()
})

test("level events resolve their owning items and deduplicate them", async () => {
  const state = fixture()
  await inventoryBookHandler({
    event: { name: InventoryEvents.INVENTORY_LEVEL_UPDATED, data: { inventory_item_id: "item_a", ids: ["level_a", "level_b"] } },
    container: state.container,
  } as never)
  expect(state.retrieveInventoryLevel).toHaveBeenCalledTimes(2)
  expect(state.run.mock.calls.map(([call]) => call.input.inventoryItemId)).toEqual(["item_a", "item_b"])
})


test.each([InventoryEvents.INVENTORY_ITEM_CREATED, InventoryEvents.INVENTORY_ITEM_UPDATED, InventoryEvents.INVENTORY_LEVEL_UPDATED])(
  "snapshot-owned %s does not start a second workflow", async name => {
    const state = fixture()
    await inventoryBookHandler({ event: { name, data: { id: "item_a" },
      metadata: { eventGroupId: "erpnext-snapshot-v1:cce5abcd-1234-4123-8abc-123456789abc" } }, container: state.container } as never)
    expect(state.run).not.toHaveBeenCalled()
    expect(state.retrieveInventoryLevel).not.toHaveBeenCalled()
  })

test.each([undefined, {}, { eventGroupId: "checkout-reservation" }, { eventGroupId: "erpnext-snapshot-v1:invalid" }])(
  "native inventory updates without this snapshot context still reconcile: %p", async metadata => {
    const state = fixture()
    await inventoryBookHandler({ event: { name: InventoryEvents.INVENTORY_LEVEL_UPDATED,
      data: { inventory_item_id: "item_a" }, metadata }, container: state.container } as never)
    expect(state.run).toHaveBeenCalledWith({ input: { inventoryItemId: "item_a" } })
  })
