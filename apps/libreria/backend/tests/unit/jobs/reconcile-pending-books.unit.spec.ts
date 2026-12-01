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
    key === Modules.INVENTORY ? inventory : undefined) } as never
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
    key === Modules.INVENTORY ? inventory : undefined) } as never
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
