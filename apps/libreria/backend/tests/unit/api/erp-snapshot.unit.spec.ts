import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { updateProductVariantsWorkflow } from "@medusajs/medusa/core-flows"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { POST } from "../../../src/api/admin/erpnext/snapshot/route"
import { reconcileInventoryBookWorkflow } from "../../../src/workflows/inventory-book"

jest.mock("@medusajs/medusa/core-flows", () => ({ updateProductVariantsWorkflow: jest.fn() }))
jest.mock("../../../src/workflows/inventory-book", () => ({
  ...jest.requireActual("../../../src/workflows/inventory-book/isbn"), reconcileInventoryBookWorkflow: jest.fn(),
}))
const isbn = "9788433980830"

function fixture(overrides: Record<string, unknown> = {}) {
  const body = { isbn, item_code: "erp-book", location_id: "warehouse", stocked_quantity: 2,
    mode: "on_demand", approved_price: 45000, lead_days: 5, sku: isbn, ...overrides }
  const inventory = {
    listInventoryItems: jest.fn().mockResolvedValue([]), createInventoryItems: jest.fn().mockResolvedValue({ id: "inventory" }),
    updateInventoryItems: jest.fn(), listInventoryLevels: jest.fn().mockResolvedValue([]),
    createInventoryLevels: jest.fn(), updateInventoryLevels: jest.fn(),
  }
  const reconcile = jest.fn().mockResolvedValue({ result: { variantId: "variant" } })
  const update = jest.fn().mockResolvedValue({})
  jest.mocked(reconcileInventoryBookWorkflow).mockReturnValue({ run: reconcile } as never)
  jest.mocked(updateProductVariantsWorkflow).mockReturnValue({ run: update } as never)
  const events = { releaseGroupedEvents: jest.fn().mockResolvedValue(undefined) }
  const logger = { info: jest.fn() }
  const req = { body, scope: { resolve: (key: string) => key === ContainerRegistrationKeys.LOGGER ? logger : key === Modules.EVENT_BUS ? events : inventory } } as unknown as MedusaRequest
  const response = { status: jest.fn().mockReturnThis(), json: jest.fn() }
  return { body, inventory, req, res: response as unknown as MedusaResponse, response, reconcile, update, logger, events }
}

test("invalid ERP identity, money, quantities and lead times are rejected before any write", async () => {
  for (const change of [
    { isbn: "invalid" }, { item_code: "" }, { location_id: "" }, { stocked_quantity: -1 }, { stocked_quantity: Infinity },
    { mode: "invalid" }, { approved_price: 0 }, { approved_price: NaN }, { supply_origin: "other" },
    { lead_days: -1 }, { lead_days: 0.5 }, { sku: "another-book" },
    { original_price_reference: { currency: "USD", amount: 10, cop_per_unit: 4000, rate_date: "2026-01-01" } },
    { original_price_reference: { currency: "EUR", amount: -1, cop_per_unit: 4000, rate_date: "2026-01-01" } },
    { original_price_reference: { currency: "EUR", amount: 10, cop_per_unit: 0, rate_date: "invalid" } },
  ]) {
    const state = fixture(change)
    await POST(state.req, state.res)
    expect(state.response.status).toHaveBeenCalledWith(422)
    expect(state.inventory.createInventoryItems).not.toHaveBeenCalled()
    expect(state.inventory.updateInventoryItems).not.toHaveBeenCalled()
  }
})

test("native snapshots create absolute levels and allow backorders only for confirmed supplier availability", async () => {
  const state = fixture({ supplier_available: true, metadata_workflow: "publisher", supply_origin: "import",
    original_price_reference: { currency: "EUR", amount: 10, cop_per_unit: 4500, rate_date: "2026-01-01" } })
  await POST(state.req, state.res)
  expect(state.inventory.createInventoryItems).toHaveBeenCalledWith({ sku: isbn, metadata: expect.objectContaining({
    erpnext_item_code: "erp-book", erpnext_stocked_quantity: 2, erpnext_supplier_available: true,
    erpnext_metadata_workflow: "publisher", erpnext_supply_origin: "import",
  }) }, expect.objectContaining({ eventGroupId: expect.stringMatching(/^erpnext-snapshot-v1:/) }))
  expect(state.inventory.createInventoryLevels).toHaveBeenCalledWith({ inventory_item_id: "inventory", location_id: "warehouse", stocked_quantity: 2 }, expect.objectContaining({ eventGroupId: expect.stringMatching(/^erpnext-snapshot-v1:/) }))
  expect(state.update).toHaveBeenCalledWith({ input: { product_variants: [{ id: "variant", manage_inventory: true, allow_backorder: true }] } })
  const events = state.logger.info.mock.calls.map(([line]) => JSON.parse(line))
  expect(state.reconcile).toHaveBeenCalledWith({ input: { inventoryItemId: "inventory" } })
  expect(events.filter(event => event.state === "completed").map(event => event.phase)).toEqual([
    "snapshot.inventory_lookup", "snapshot.inventory_write", "snapshot.level_lookup", "snapshot.level_write",
    "snapshot.reconcile", "snapshot.variant_policy",
  ])
  expect(new Set(events.map(event => event.trace_id)).size).toBe(1)
  const existing = fixture({ bookstore_id: "filosofica", sku: `filosofica-${isbn}`, approved_price: null })
  existing.inventory.listInventoryItems.mockResolvedValue([{ id: "existing", metadata: { retained: true, erpnext_item_code: "erp-book" } }])
  existing.inventory.listInventoryLevels.mockResolvedValue([{ id: "level" }])
  await POST(existing.req, existing.res)
  expect(existing.inventory.updateInventoryItems).toHaveBeenCalledWith({ id: "existing", metadata: expect.objectContaining({ retained: true, bookstore_id: "filosofica" }) }, expect.objectContaining({ eventGroupId: expect.stringMatching(/^erpnext-snapshot-v1:/) }))
  expect(existing.inventory.updateInventoryLevels).toHaveBeenCalledWith({ inventory_item_id: "existing", location_id: "warehouse", stocked_quantity: 2 }, expect.objectContaining({ eventGroupId: expect.stringMatching(/^erpnext-snapshot-v1:/) }))
  expect(existing.update.mock.calls[0][0].input.product_variants[0].allow_backorder).toBe(false)
})

test("an existing inventory identity cannot be reassigned to another ERP item", async () => {
  const state = fixture()
  state.inventory.listInventoryItems.mockResolvedValue([{ id: "foreign", metadata: { erpnext_item_code: "other" } }])
  await POST(state.req, state.res)
  expect(state.response.status).toHaveBeenCalledWith(409)
  expect(state.inventory.updateInventoryItems).not.toHaveBeenCalled()
})

test("used copies require their own identity, uploaded photo, condition and zero-or-one physical stock", async () => {
  const used = { bookstore_id: "segundazo-libros", book_condition: "used", sku: "segundazo-copy",
    mode: "stock", stocked_quantity: 1, condition_description: "Marked cover", price_approval: "reviewed",
    inventory_images: [{ file_id: "photo", url: "https://inventory.invalid/files/photo.jpg" }] }
  const valid = fixture(used)
  await POST(valid.req, valid.res)
  expect(valid.inventory.createInventoryItems).toHaveBeenCalledWith(expect.objectContaining({ sku: "segundazo-copy" }), expect.objectContaining({ eventGroupId: expect.stringMatching(/^erpnext-snapshot-v1:/) }))
  expect(valid.update.mock.calls[0][0].input.product_variants[0].allow_backorder).toBe(false)
  for (const change of [{ stocked_quantity: 2 }, { stocked_quantity: 0.5 }, { mode: "on_demand" }, { condition_description: "" }, { inventory_images: [] }]) {
    const state = fixture({ ...used, ...change })
    await POST(state.req, state.res)
    expect(state.response.status).toHaveBeenCalledWith(422)
    expect(state.inventory.createInventoryItems).not.toHaveBeenCalled()
  }
})

describe("dedicated bookstore backend", () => {
  const saved = process.env.BOOKSTORE_ID
  afterEach(() => { if (saved === undefined) delete process.env.BOOKSTORE_ID; else process.env.BOOKSTORE_ID = saved })

  test("refuses another bookstore's book before any write", async () => {
    process.env.BOOKSTORE_ID = "filosofica"
    const state = fixture()
    await POST(state.req, state.res)
    expect(state.response.status).toHaveBeenCalledWith(409)
    expect(state.response.json).toHaveBeenCalledWith(expect.objectContaining({ code: "bookstore_mismatch" }))
    expect(state.inventory.listInventoryItems).not.toHaveBeenCalled()
    expect(state.inventory.createInventoryItems).not.toHaveBeenCalled()
  })

  test("accepts its own books", async () => {
    process.env.BOOKSTORE_ID = "filosofica"
    const state = fixture({ bookstore_id: "filosofica", sku: `filosofica-${isbn}` })
    await POST(state.req, state.res)
    expect(state.response.status).not.toHaveBeenCalledWith(409)
    expect(state.inventory.createInventoryItems).toHaveBeenCalledWith(expect.objectContaining({ sku: `filosofica-${isbn}` }), expect.objectContaining({ eventGroupId: expect.stringMatching(/^erpnext-snapshot-v1:/) }))
  })
})


test("snapshot groups only its writes and releases events before acknowledging", async () => {
  const state = fixture()
  await POST(state.req, state.res)
  const context = state.inventory.createInventoryItems.mock.calls[0][1]
  expect(state.inventory.createInventoryLevels.mock.calls[0][1]).toEqual(context)
  expect(state.events.releaseGroupedEvents).toHaveBeenCalledWith(context.eventGroupId)
  expect(state.reconcile.mock.invocationCallOrder[0]).toBeLessThan(state.events.releaseGroupedEvents.mock.invocationCallOrder[0])
  expect(state.events.releaseGroupedEvents.mock.invocationCallOrder[0]).toBeLessThan(state.response.json.mock.invocationCallOrder[0])
  expect(state.inventory.createInventoryItems.mock.calls[0][0].metadata).not.toHaveProperty("erpnext_reconciliation_owner")
})

test("failed snapshot releases its native events without acknowledging the ERP cursor", async () => {
  const state = fixture()
  const failure = new Error("native reconcile failed")
  state.reconcile.mockRejectedValueOnce(failure)
  await expect(POST(state.req, state.res)).rejects.toBe(failure)
  expect(state.events.releaseGroupedEvents).toHaveBeenCalledTimes(1)
  expect(state.response.json).not.toHaveBeenCalled()
})

test("an exhausted source transport read returns 503 after releasing native events", async () => {
  const state = fixture()
  const result = { status: "awaiting_sources", retryableSourceRead: true, reason: "fetch failed", variantId: "variant" }
  state.reconcile.mockResolvedValueOnce({ result })
  await POST(state.req, state.res)
  expect(state.response.status).toHaveBeenCalledWith(503)
  expect(state.response.json).toHaveBeenCalledWith({ code: "catalog_sources_temporarily_unavailable", result })
  expect(state.events.releaseGroupedEvents).toHaveBeenCalledTimes(1)
  expect(state.events.releaseGroupedEvents.mock.invocationCallOrder[0]).toBeLessThan(state.response.json.mock.invocationCallOrder[0])
})

test.each([undefined, false])("incomplete or rejected source content remains a 200 pending result (%p)", async retryableSourceRead => {
  const state = fixture()
  const result = { status: "awaiting_sources", reason: "Missing source content", retryableSourceRead }
  state.reconcile.mockResolvedValueOnce({ result })
  await POST(state.req, state.res)
  expect(state.response.status).not.toHaveBeenCalledWith(503)
  expect(state.response.json).toHaveBeenCalledWith({ result })
  expect(state.events.releaseGroupedEvents).toHaveBeenCalledTimes(1)
})
