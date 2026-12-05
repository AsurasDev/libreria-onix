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
it("validates every Filosófica identity constraint", () => {
  const filosofica = {
    id: "filosofica",
    sku: "filosofica-9788433980830",
    metadata: { bookstore_id: "filosofica", isbn: "9788433980830" },
  }
  expect(inventoryBookIdentity(filosofica)).toEqual({
    isbn: "9788433980830",
    sku: "filosofica-9788433980830",
    used: false,
    bookstoreId: "filosofica",
  })
  expect(inventoryBookIdentity({
    ...filosofica,
    metadata: { ...filosofica.metadata, book_condition: "new" },
  }).used).toBe(false)
  expect(() => inventoryBookIdentity({
    ...filosofica,
    metadata: { ...filosofica.metadata, book_condition: "used" },
  })).toThrow("Filosófica requiere libro nuevo")
  expect(() => inventoryBookIdentity({ ...filosofica, sku: "filosofica-otra-copia" })).toThrow(
    "Filosófica requiere libro nuevo"
  )
  expect(() => inventoryBookIdentity({
    ...filosofica,
    metadata: { ...filosofica.metadata, bookstore_id: "literaria" },
  })).toThrow("Filosófica requiere libro nuevo")
})
it.each([
  { ...item, sku: "9788433980830" },
  { ...item, metadata: { ...item.metadata, bookstore_id: "literaria" } },
  { ...item, metadata: { ...item.metadata, book_condition: "new" } },
  { ...item, metadata: { ...item.metadata, isbn: "9788433980831" } },
])("rejects ambiguous or invalid copy identity", candidate => expect(() => inventoryBookIdentity(candidate)).toThrow())
it("rejects unknown bookstores and malformed identities at nullable boundaries", () => {
  expect(() => inventoryBookIdentity({ id: "unknown", sku: "9788433980830", metadata: { bookstore_id: "otra" } })).toThrow(
    "Librería no reconocida."
  )
  expect(() => inventoryBookIdentity({ id: "missing-sku", sku: null, metadata: null })).toThrow()
  expect(() => inventoryBookIdentity({
    ...item,
    metadata: { ...item.metadata, isbn: 9788433980830 },
  })).toThrow()
  expect(() => inventoryBookIdentity({
    id: "filosofica-missing-isbn",
    sku: "filosofica-9788433980830",
    metadata: { bookstore_id: "filosofica" },
  })).toThrow()
})
it("requires actual uploaded photos and a nonempty condition", () => {
  expect(secondhandPresentation(item).images[0].file_id).toBe("file1")
  for (const change of [{ condition_description: " " }, { inventory_images: [] }, { inventory_images: [{ url: "https://publisher.test/cover.jpg" }] }]) {
    expect(() => secondhandPresentation({ ...item, metadata: { ...item.metadata, ...change } })).toThrow()
  }
})
it("rejects every malformed inventory-photo shape", () => {
  const malformedMetadata = [
    null,
    { condition_description: 123, inventory_images: [{ file_id: "file1", url: "https://inventory.test/cover.jpg" }] },
    { condition_description: "Usado", inventory_images: "not-an-array" },
    { condition_description: "Usado", inventory_images: [null] },
    { condition_description: "Usado", inventory_images: [{ file_id: "", url: "https://inventory.test/cover.jpg" }] },
    { condition_description: "Usado", inventory_images: [{ file_id: "file1", url: 123 }] },
    { condition_description: "Usado", inventory_images: [{ file_id: "file1", url: "ftp://inventory.test/cover.jpg" }] },
  ]

  for (const metadata of malformedMetadata) {
    expect(() => secondhandPresentation({ id: "malformed", sku: "segundazo-malformed", metadata })).toThrow(
      "Segundazo requiere descripción de condición"
    )
  }
})
it("accepts shared bibliography without editorial cover or optional assets only for inventory photos", () => {
  const akeneo = { isbn: "9788433980830", title: "Las gratitudes", description: "Sinopsis", enabled: true } as unknown as AkeneoBook
  const directus = { bookId: "b1", author: { name: "Delphine" }, publisher: { name: "Anagrama" }, assets: [] } as unknown as DirectusBookParties
  expect(determineCatalogStatus({ akeneo, directus, hasCopPrice: true, inventoryCover: true })).toBe("ready")
  expect(determineCatalogStatus({ akeneo, directus, hasCopPrice: true })).toBe("awaiting_sources")
  expect(determineCatalogStatus({ akeneo: null, directus, hasCopPrice: true, inventoryCover: true })).toBe("awaiting_sources")
})
