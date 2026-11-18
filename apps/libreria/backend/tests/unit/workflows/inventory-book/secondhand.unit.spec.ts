import type { AkeneoBook, DirectusBookParties } from "../../../../src/workflows/inventory-book/types"
import { inventoryBookIdentity, secondhandPresentation, SEGUNDAZO } from "../../../../src/workflows/inventory-book/secondhand"
import { determineCatalogStatus } from "../../../../src/workflows/inventory-book/sources"
const item = { id: "inv_copy", sku: "segundazo-copia-1", metadata: {
  bookstore_id: SEGUNDAZO, book_condition: "used", isbn: "9788433980830",
  condition_description: "Subrayado a lápiz; cubierta con marcas.",
  inventory_images: [{ file_id: "file1", url: "https://inventory.test/files/copy.jpg" }],
} }
it("keeps a copy SKU separate from the shared ISBN and Literaria", () => {
  expect(inventoryBookIdentity(item)).toEqual({ isbn: "9788433980830", sku: "segundazo-copia-1", used: true })
  expect(inventoryBookIdentity({ ...item, sku: "segundazo-copia-2" }).sku).not.toBe(item.sku)
  expect(inventoryBookIdentity({ id: "new", sku: "9788433980830" }).used).toBe(false)
})
it.each([
  { ...item, sku: "9788433980830" },
  { ...item, metadata: { ...item.metadata, bookstore_id: "literaria" } },
  { ...item, metadata: { ...item.metadata, book_condition: "new" } },
  { ...item, metadata: { ...item.metadata, isbn: "9788433980831" } },
])("rejects ambiguous or invalid copy identity", candidate => expect(() => inventoryBookIdentity(candidate)).toThrow())
it("requires actual uploaded photos and a nonempty condition", () => {
  expect(secondhandPresentation(item).images[0].file_id).toBe("file1")
  for (const change of [{ condition_description: " " }, { inventory_images: [] }, { inventory_images: [{ url: "https://publisher.test/cover.jpg" }] }]) {
    expect(() => secondhandPresentation({ ...item, metadata: { ...item.metadata, ...change } })).toThrow()
  }
})
it("accepts shared bibliography without editorial cover or optional assets only for inventory photos", () => {
  const akeneo = { isbn: "9788433980830", title: "Las gratitudes", description: "Sinopsis", enabled: true } as unknown as AkeneoBook
  const directus = { bookId: "b1", author: { name: "Delphine" }, publisher: { name: "Anagrama" }, assets: [] } as unknown as DirectusBookParties
  expect(determineCatalogStatus({ akeneo, directus, hasCopPrice: true, inventoryCover: true })).toBe("ready")
  expect(determineCatalogStatus({ akeneo, directus, hasCopPrice: true })).toBe("awaiting_sources")
  expect(determineCatalogStatus({ akeneo: null, directus, hasCopPrice: true, inventoryCover: true })).toBe("awaiting_sources")
})
