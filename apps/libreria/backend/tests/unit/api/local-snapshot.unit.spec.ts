import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { POST } from "../../../src/api/admin/erpnext/local-snapshot/route"
import { reconcileInventoryBookWorkflow } from "../../../src/workflows/inventory-book"

jest.mock("../../../src/workflows/inventory-book", () => ({ reconcileInventoryBookWorkflow: jest.fn() }))
const isbn = "9788433980830"

function fixture(overrides: Record<string, unknown> = {}) {
  const body = { isbn, item_code: "erp-book", location_id: "local", warehouse: "Local warehouse", stocked_quantity: 2,
    approved_price_cop: 45000, approval: "reviewed", acknowledged_fulfilled_quantity: 0, ...overrides }
  const db = { raw: jest.fn().mockResolvedValue({ rows: [{ count: 2, version_ok: true }] }) }
  const locations = { retrieveStockLocation: jest.fn().mockResolvedValue({ metadata: { erpnext_warehouse: body.warehouse, supply_type: "local" } }) }
  const graph = jest.fn().mockImplementation(async ({ entity }: { entity: string }) => entity === "product_variant"
    ? { data: [{ inventory_items: [{ inventory: { id: "canonical" } }], product: { sales_channels: [{ id: "store" }] } }] }
    : { data: [{ sales_channels: [{ id: "store" }] }] })
  const inventory = {
    listInventoryItems: jest.fn().mockResolvedValue([]), createInventoryItems: jest.fn().mockResolvedValue({ id: "native" }),
    updateInventoryItems: jest.fn(), deleteInventoryItems: jest.fn().mockResolvedValue(undefined),
    listInventoryLevels: jest.fn().mockResolvedValue([]), createInventoryLevels: jest.fn(), updateInventoryLevels: jest.fn(),
  }
  const locking = { execute: jest.fn().mockImplementation(async (_keys, callback) => callback()) }
  const run = jest.fn().mockResolvedValue({ result: { variantId: "local-variant" } })
  jest.mocked(reconcileInventoryBookWorkflow).mockReturnValue({ run } as never)
  const dependencies = { [ContainerRegistrationKeys.PG_CONNECTION]: db, [ContainerRegistrationKeys.QUERY]: { graph },
    [Modules.INVENTORY]: inventory, [Modules.STOCK_LOCATION]: locations, [Modules.LOCKING]: locking }
  const req = { body, scope: { resolve: (key: string) => dependencies[key] } } as unknown as MedusaRequest
  const response = { status: jest.fn().mockReturnThis(), json: jest.fn() }
  return { body, db, locations, graph, inventory, locking, run, req, res: response as unknown as MedusaResponse, response }
}

test("local snapshots require an explicit ERP fulfillment acknowledgement and installed database guards", async () => {
  for (const change of [{ approval: "" }, { acknowledged_fulfilled_quantity: undefined }, { stocked_quantity: 0.5 }]) {
    const state = fixture(change); await POST(state.req, state.res)
    expect(state.response.status).toHaveBeenCalledWith(422)
    expect(state.inventory.createInventoryItems).not.toHaveBeenCalled()
  }
  const state = fixture(); state.db.raw.mockResolvedValue({ rows: [{ count: 1, version_ok: false }] })
  await POST(state.req, state.res)
  expect(state.response.status).toHaveBeenCalledWith(503)

  const missingBody = fixture()
  missingBody.req.body = undefined
  await POST(missingBody.req, missingBody.res)
  expect(missingBody.response.status).toHaveBeenCalledWith(422)
})

test("warehouse, canonical identity and all sales-channel links must be present before writes", async () => {
  const foreign = fixture(); foreign.locations.retrieveStockLocation.mockResolvedValue({ metadata: { erpnext_warehouse: "other", supply_type: "local" } })
  await POST(foreign.req, foreign.res)
  expect(foreign.response.status).toHaveBeenCalledWith(422)
  const absent = fixture(); absent.graph.mockResolvedValue({ data: [] })
  await POST(absent.req, absent.res)
  expect(absent.response.status).toHaveBeenCalledWith(409)
  const unlinked = fixture(); unlinked.graph.mockResolvedValueOnce({ data: [{ inventory_items: [{ inventory: { id: "canonical" } }], product: { sales_channels: [{ id: "store" }] } }] }).mockResolvedValueOnce({ data: [] })
  await POST(unlinked.req, unlinked.res)
  expect(unlinked.response.status).toHaveBeenCalledWith(422)
  expect(unlinked.inventory.createInventoryItems).not.toHaveBeenCalled()

  const noChannels = fixture()
  noChannels.graph.mockResolvedValue({ data: [{ inventory_items: [{ inventory: { id: "canonical" } }] }] })
  await POST(noChannels.req, noChannels.res)
  expect(noChannels.response.status).toHaveBeenCalledWith(422)

  const noLocationChannels = fixture()
  noLocationChannels.graph.mockImplementation(async ({ entity }: { entity: string }) => entity === "product_variant"
    ? { data: [{ inventory_items: [{ inventory: { id: "canonical" } }], product: { sales_channels: [{ id: "store" }] } }] }
    : { data: [] })
  await POST(noLocationChannels.req, noLocationChannels.res)
  expect(noLocationChannels.response.status).toHaveBeenCalledWith(422)
  expect(noLocationChannels.inventory.createInventoryItems).not.toHaveBeenCalled()
  expect(noLocationChannels.inventory.createInventoryLevels).not.toHaveBeenCalled()
})

test("new local identity is written under the SKU and native inventory locks with absolute stock", async () => {
  const state = fixture(); await POST(state.req, state.res)
  expect(state.locking.execute.mock.calls.map(call => call[0])).toEqual([[`literaria-local-snapshot:literaria-local-${isbn}`], ["canonical"], ["native"]])
  expect(state.inventory.createInventoryLevels).toHaveBeenCalledWith(expect.objectContaining({ stocked_quantity: 2,
    metadata: expect.objectContaining({ local_acknowledged_fulfilled_quantity: 0, local_snapshot_revision: expect.any(String) }) }))
  expect(state.run.mock.calls.map(call => call[0].input.inventoryItemId)).toEqual(["canonical", "native"])
  const existing = fixture({ stocked_quantity: 1 })
  existing.inventory.listInventoryItems.mockResolvedValue([{ id: "native", metadata: { supply_type: "local", erpnext_item_code: "erp-book", erpnext_warehouse: "Local warehouse" } }])
  existing.inventory.listInventoryLevels.mockResolvedValue([{ location_id: "local", reserved_quantity: 1, metadata: { retained: true } }])
  await POST(existing.req, existing.res)
  expect(existing.inventory.updateInventoryLevels).toHaveBeenCalledWith(expect.objectContaining({ stocked_quantity: 1 }))
  expect(existing.inventory.updateInventoryItems).toHaveBeenCalledTimes(1)
  expect(existing.inventory.createInventoryItems).not.toHaveBeenCalled()
})

test("conflicts never update metadata and a failed new level removes its provisional identity", async () => {
  for (const level of [{ location_id: "other" }, { location_id: "local", reserved_quantity: 3 }]) {
    const state = fixture(); state.inventory.listInventoryLevels.mockResolvedValue([level])
    await POST(state.req, state.res)
    expect(state.response.status).toHaveBeenCalledWith(409)
    expect(state.inventory.deleteInventoryItems).toHaveBeenCalledWith(["native"])
    expect(state.inventory.updateInventoryItems).not.toHaveBeenCalled()
  }
  const foreign = fixture(); foreign.inventory.listInventoryItems.mockResolvedValue([{ id: "foreign", metadata: { supply_type: "import" } }])
  await POST(foreign.req, foreign.res)
  expect(foreign.response.status).toHaveBeenCalledWith(409)
  const missingMetadata = fixture(); missingMetadata.inventory.listInventoryItems.mockResolvedValue([{ id: "foreign" }])
  await POST(missingMetadata.req, missingMetadata.res)
  expect(missingMetadata.response.status).toHaveBeenCalledWith(409)
  for (const message of ["ERP has not acknowledged current local fulfillment balance", "Local stock cannot be less than reservations"]) {
    const state = fixture(); state.inventory.createInventoryLevels.mockRejectedValue(new Error(message))
    await POST(state.req, state.res)
    expect(state.response.status).toHaveBeenCalledWith(409)
  }
  const unexpected = fixture(); unexpected.inventory.createInventoryLevels.mockRejectedValue(new Error("storage unavailable"))
  await expect(POST(unexpected.req, unexpected.res)).rejects.toThrow("storage unavailable")
  const stringFailure = fixture(); stringFailure.inventory.createInventoryLevels.mockRejectedValue("storage unavailable")
  await expect(POST(stringFailure.req, stringFailure.res)).rejects.toBe("storage unavailable")
  const nullFailure = fixture(); nullFailure.inventory.createInventoryLevels.mockRejectedValue(null)
  await expect(POST(nullFailure.req, nullFailure.res)).rejects.toBeNull()
})

test("a dedicated backend other than Literaria refuses local stock before any write", async () => {
  process.env.BOOKSTORE_ID = "segundazo-libros"
  try {
    const state = fixture()
    await POST(state.req, state.res)
    expect(state.response.status).toHaveBeenCalledWith(409)
    expect(state.response.json).toHaveBeenCalledWith(expect.objectContaining({ code: "bookstore_mismatch" }))
    expect(state.db.raw).not.toHaveBeenCalled()
    expect(state.inventory.createInventoryItems).not.toHaveBeenCalled()
  } finally { delete process.env.BOOKSTORE_ID }
})


test("channel authorization is read under both snapshot and canonical reconciliation locks before writes", async () => {
  const state = fixture()
  const held = new Set<string>()
  state.locking.execute.mockImplementation(async (keys: string[], operation: () => Promise<unknown>) => {
    for (const key of keys) held.add(key)
    try { return await operation() } finally { for (const key of keys) held.delete(key) }
  })
  state.graph.mockImplementation(async ({ entity, fields }: { entity: string; fields?: string[] }) => {
    if (entity === "stock_location" || fields?.includes("product.sales_channels.id")) {
      expect(held.has(`literaria-local-snapshot:literaria-local-${isbn}`)).toBe(true)
      expect(held.has("canonical")).toBe(true)
      expect(state.inventory.createInventoryItems).not.toHaveBeenCalled()
    }
    return entity === "product_variant"
      ? { data: [{ inventory_items: [{ inventory: { id: "canonical" } }], product: { sales_channels: [{ id: "store" }] } }] }
      : { data: [{ sales_channels: [{ id: "store" }] }] }
  })
  await POST(state.req, state.res)
  expect(state.response.json).toHaveBeenCalledWith({ result: { variantId: "local-variant" } })
  expect(held.size).toBe(0)
})
