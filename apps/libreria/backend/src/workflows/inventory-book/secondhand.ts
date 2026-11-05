import { requireIsbn13 } from "./isbn"

export const SEGUNDAZO = "segundazo-libros"
export type InventoryBook = { id: string; sku: string | null; metadata?: Record<string, unknown> | null }

export function inventoryBookIdentity(item: InventoryBook) {
  const m = item.metadata ?? {}
  if (m.bookstore_id === "filosofica" || item.sku?.startsWith("filosofica-")) {
    const isbn = requireIsbn13(typeof m.isbn === "string" ? m.isbn : "")
    if (m.bookstore_id !== "filosofica" || (m.book_condition && m.book_condition !== "new") || item.sku !== `filosofica-${isbn}`) {
      throw new Error("Filosófica requiere libro nuevo, ISBN bibliográfico y SKU filosofica-<ISBN>.")
    }
    return { isbn, sku: item.sku, used: false, bookstoreId: "filosofica" }
  }
  if (m.bookstore_id && !["literaria", SEGUNDAZO].includes(String(m.bookstore_id))) throw new Error("Librería no reconocida.")
  const used = m.book_condition === "used" || m.bookstore_id === SEGUNDAZO || item.sku?.startsWith("segundazo-")
  if (!used) return { isbn: requireIsbn13(item.sku), sku: requireIsbn13(item.sku), used: false }
  if (m.bookstore_id !== SEGUNDAZO || m.book_condition !== "used" ||
      !item.sku || !/^segundazo-[a-z0-9][a-z0-9-]{0,100}$/.test(item.sku)) {
    throw new Error("El ejemplar usado requiere librería segundazo-libros, condición used y SKU segundazo-<ejemplar>.")
  }
  return { isbn: requireIsbn13(typeof m.isbn === "string" ? m.isbn : ""), sku: item.sku, used: true }
}

export function secondhandPresentation(item: InventoryBook) {
  const m = item.metadata ?? {}
  const condition = typeof m.condition_description === "string" ? m.condition_description.trim() : ""
  const images = Array.isArray(m.inventory_images) ? m.inventory_images : []
  if (!condition || !images.length || images.some((image: { file_id?: unknown; url?: unknown } | null) =>
      !image || typeof image.file_id !== "string" || !image.file_id ||
      typeof image.url !== "string" || !/^https?:\/\//.test(image.url))) {
    throw new Error("Segundazo requiere descripción de condición y fotografías cargadas al inventario (la primera es la portada).")
  }
  return { condition, images: images as Array<{ file_id: string; url: string }> }
}
