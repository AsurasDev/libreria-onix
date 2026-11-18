import type { AkeneoBook, DirectusBookParties } from "../../../../src/workflows/inventory-book/types"
import { inventoryBookIdentity } from "../../../../src/workflows/inventory-book/secondhand"
import { determineCatalogStatus } from "../../../../src/workflows/inventory-book/sources"
const isbn = "9788433980830"
const book = { id: "inv_filosofica", sku: `filosofica-${isbn}`, metadata: { bookstore_id: "filosofica", book_condition: "new", isbn } }
it("separates stock identity from the shared PIM ISBN", () => {
  expect(inventoryBookIdentity(book)).toEqual({ isbn, sku: `filosofica-${isbn}`, used: false, bookstoreId: "filosofica" })
  expect(inventoryBookIdentity({ id: "literaria", sku: isbn }).sku).not.toBe(inventoryBookIdentity(book).sku)
})
it.each([
  { ...book, sku: isbn },
  { ...book, metadata: { ...book.metadata, bookstore_id: "literaria" } },
  { ...book, metadata: { ...book.metadata, book_condition: "used" } },
  { ...book, metadata: { ...book.metadata, isbn: "9788433980831" } },
  { ...book, metadata: { ...book.metadata, bookstore_id: "unknown" } },
])("rejects inconsistent new-book ownership", item => expect(() => inventoryBookIdentity(item)).toThrow())
it("keeps Literaria's publication rules, without the used-copy image exception", () => {
  const akeneo = { isbn, title: "Filosofía", description: "Descripción", enabled: true } as unknown as AkeneoBook
  const directus = { bookId: "b", author: {}, publisher: {}, assets: [] } as unknown as DirectusBookParties
  expect(determineCatalogStatus({ akeneo, directus, hasCopPrice: true })).toBe("awaiting_sources")
})
