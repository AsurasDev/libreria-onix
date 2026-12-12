import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import reconcilePendingBooks, { config } from "../../../src/jobs/reconcile-pending-books"
import { reconcileInventoryBookWorkflow, shouldReconcileCatalogInventoryItem } from "../../../src/workflows/inventory-book"

jest.mock("../../../src/workflows/inventory-book", () => ({
  isValidIsbn13: jest.fn((value: string) => /^\d{13}$/.test(value)),
  shouldReconcileCatalogInventoryItem: jest.fn(({ productStatus }: { productStatus?: string }) => productStatus !== "blocked"),
  reconcileInventoryBookWorkflow: jest.fn(),
}))

const isbn = "9788433980830"

test("scheduled reconciliation pages native inventory and routes canonical, used and Filosófica identities", async () => {
  const run = jest.fn().mockResolvedValue({})
  jest.mocked(reconcileInventoryBookWorkflow).mockReturnValue({ run } as never)
  const products = [
    { metadata: { inventory_item_id: "canonical-item", isbn, catalog_sync_status: "ready" }, variants: [{ sku: isbn }] },
    { metadata: { isbn: "9780306406157", catalog_sync_status: "blocked" }, variants: [{ sku: "9780306406157" }] },
    { metadata: { bookstore_id: "segundazo-libros", book_condition: "used", isbn }, variants: [{ sku: "segundazo-copy" }] },
  ]
  const query = { graph: jest.fn().mockResolvedValue({ data: products }) }
  const inventory = { listInventoryItems: jest.fn()
    .mockResolvedValueOnce(Array.from({ length: 500 }, (_, index) => ({ id: `invalid-${index}`, sku: "bad", metadata: {} })))
    .mockResolvedValueOnce([
      { id: "canonical-item", sku: isbn, metadata: {} },
      { id: "used-item", sku: "segundazo-copy", metadata: { bookstore_id: "segundazo-libros", book_condition: "used", isbn } },
      { id: "philosophy-item", sku: `filosofica-${isbn}`, metadata: { bookstore_id: "filosofica", isbn } },
      { id: "blocked-item", sku: "9780306406157", metadata: {} },
      { id: "invalid", sku: "bad", metadata: {} },
    ]) }
  const container = { resolve: jest.fn((key: string) => key === ContainerRegistrationKeys.QUERY ? query :
    key === Modules.INVENTORY ? inventory : key === ContainerRegistrationKeys.LOGGER ? { info: jest.fn() } : undefined) } as never
  await reconcilePendingBooks(container)
  expect(inventory.listInventoryItems).toHaveBeenNthCalledWith(1, {}, { take: 500, skip: 0 })
  expect(inventory.listInventoryItems).toHaveBeenNthCalledWith(2, {}, { take: 500, skip: 500 })
  expect(run.mock.calls.map(([call]) => call.input.inventoryItemId)).toEqual([
    "canonical-item", "used-item", "philosophy-item",
  ])
  expect(shouldReconcileCatalogInventoryItem).toHaveBeenCalledWith({ sku: isbn, productExists: true, productStatus: "ready" })
  expect(config).toEqual({ name: "reconcile-pending-inventory-books", schedule: "*/5 * * * *" })
})

test("a dedicated backend reconciles only its own bookstore's inventory", async () => {
  const run = jest.fn().mockResolvedValue({})
  jest.mocked(reconcileInventoryBookWorkflow).mockReturnValue({ run } as never)
  const query = { graph: jest.fn().mockResolvedValue({ data: [] }) }
  const inventory = { listInventoryItems: jest.fn().mockResolvedValueOnce([
    { id: "literaria-item", sku: isbn, metadata: {} },
    { id: "used-item", sku: "segundazo-copy", metadata: { bookstore_id: "segundazo-libros", book_condition: "used", isbn } },
    { id: "philosophy-item", sku: `filosofica-${isbn}`, metadata: { bookstore_id: "filosofica", isbn } },
  ]) }
  const container = { resolve: jest.fn((key: string) => key === ContainerRegistrationKeys.QUERY ? query :
    key === Modules.INVENTORY ? inventory : key === ContainerRegistrationKeys.LOGGER ? { info: jest.fn() } : undefined) } as never
  const previous = process.env.BOOKSTORE_ID
  process.env.BOOKSTORE_ID = "filosofica"
  try {
    await reconcilePendingBooks(container)
  } finally {
    if (previous === undefined) delete process.env.BOOKSTORE_ID
    else process.env.BOOKSTORE_ID = previous
  }
  expect(run.mock.calls.map(([call]) => call.input.inventoryItemId)).toEqual(["philosophy-item"])
})

test("legacy interrupted reads recover first without treating incomplete metadata as transport failures", async () => {
  const run = jest.fn().mockResolvedValue({})
  jest.mocked(reconcileInventoryBookWorkflow).mockReturnValue({ run } as never)
  const items = [["ready-first", isbn], ["source-first", "9791387521493"],
    ["incomplete", "9791387521165"], ["source-second", "9791387521455"]].map(([id, bookIsbn]) => ({
    id, sku: `filosofica-${bookIsbn}`, metadata: { bookstore_id: "filosofica", isbn: bookIsbn },
  }))
  const query = { graph: jest.fn().mockResolvedValue({ data: items.map(item => ({ metadata: {
    inventory_item_id: item.id, bookstore_id: "filosofica", isbn: item.metadata.isbn,
    catalog_sync_status: item.id === "ready-first" ? "ready" : "awaiting_sources",
    catalog_sync_error: item.id.startsWith("source") ? "fetch failed" : "Missing required book metadata",
  }, variants: [{ sku: item.sku }] })) }) }
  const inventory = { listInventoryItems: jest.fn().mockResolvedValue(items) }
  const logger = { info: jest.fn() }
  const container = { resolve: jest.fn((key: string) => key === ContainerRegistrationKeys.QUERY ? query :
    key === Modules.INVENTORY ? inventory : logger) } as never
  await reconcilePendingBooks(container)
  expect(run.mock.calls.map(([call]) => call.input.inventoryItemId)).toEqual([
    "source-first", "source-second", "ready-first", "incomplete",
  ])
  expect(logger.info.mock.calls.map(([line]) => JSON.parse(line))).toEqual([
    { event: "catalog_reconciliation_pass", inventory_items: 4, interrupted_source_reads: 2, state: "started" },
    { event: "catalog_reconciliation_pass", inventory_items: 4, interrupted_source_reads: 2, state: "completed" },
  ])
})

test("a known exhausted read gets one delayed reconciliation, never an unbounded or unknown-write retry", async () => {
  jest.useFakeTimers()
  try {
    const run = jest.fn().mockResolvedValue({ result: { status: "awaiting_sources", retryableSourceRead: true, isbn } })
    jest.mocked(reconcileInventoryBookWorkflow).mockReturnValue({ run } as never)
    const query = { graph: jest.fn().mockResolvedValue({ data: [] }) }
    const inventory = { listInventoryItems: jest.fn().mockResolvedValue([
      { id: "philosophy-item", sku: `filosofica-${isbn}`, metadata: { bookstore_id: "filosofica", isbn } },
    ]) }
    const logger = { info: jest.fn() }
    const container = { resolve: jest.fn((key: string) => key === ContainerRegistrationKeys.QUERY ? query :
      key === Modules.INVENTORY ? inventory : logger) } as never
    const pending = reconcilePendingBooks(container)
    await jest.advanceTimersByTimeAsync(29_999)
    expect(run).toHaveBeenCalledTimes(1)
    await jest.advanceTimersByTimeAsync(1)
    await pending
    expect(run).toHaveBeenCalledTimes(2)
    expect(run.mock.calls.map(([args]) => args.input.inventoryItemId)).toEqual(["philosophy-item", "philosophy-item"])
    expect(logger.info.mock.calls.map(([line]) => JSON.parse(line))).toContainEqual({
      event: "catalog_reconciliation_source_retry", inventory_item_id: "philosophy-item", isbn, delay_ms: 30_000,
    })
    // A thrown workflow may have performed writes; only the known returned
    // transport state above is eligible for the delayed repetition.
    run.mockClear().mockRejectedValueOnce(new Error("unknown workflow outcome"))
    await expect(reconcilePendingBooks(container)).rejects.toThrow("unknown workflow outcome")
    expect(run).toHaveBeenCalledTimes(1)
  } finally { jest.useRealTimers() }
})
