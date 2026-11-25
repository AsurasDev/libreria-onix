// Estado puro de la barra de categorías del inicio
// (docs/design/filosofica/minimal.jsx, MnCategories y Home).

import { COLLECTION_DEFINITIONS } from "@modules/literaria/data/books"

/** Vistas del inicio que no son una colección (partes 6–8 de la épica #55). */
export const SPECIAL_VIEWS = ["buscar", "autores", "editoriales", "guardados"] as const
export type SpecialView = (typeof SPECIAL_VIEWS)[number]

export const isSpecialView = (key: string | null): key is SpecialView =>
  key !== null && (SPECIAL_VIEWS as readonly string[]).includes(key)

export type CategoryTab = {
  key: string
  label: string
  kind: "search" | "collection" | "group" | "saved"
  /** Libros de la colección, autores o editoriales; en Guardados, solo si hay alguno. */
  count?: number
  /** Color de la colección para la ficha facetada. */
  color?: string
}

type TabBook = { id: string; author?: string; publisher?: string; collection?: string }

const distinct = (books: readonly TabBook[], field: "author" | "publisher") =>
  new Set(books.map((book) => (book[field] ?? "").trim()).filter(Boolean)).size

/** Libros de una colección, en el orden del catálogo. */
export const collectionBooks = <T extends { collection?: string }>(books: readonly T[], slug: string): T[] =>
  books.filter((book) => book.collection === slug)

/**
 * Pestañas en el orden del diseño: Buscar, las 8 colecciones, Autores,
 * Editoriales y ♡ Guardados. No hay «Todo»: sin selección se ven las filas.
 */
export function categoryTabs(books: readonly TabBook[], savedCount = 0): CategoryTab[] {
  return [
    { key: "buscar", label: "Buscar", kind: "search" },
    ...COLLECTION_DEFINITIONS.map((c): CategoryTab => ({
      key: c.slug, label: c.short, kind: "collection", color: c.bg, count: collectionBooks(books, c.slug).length,
    })),
    { key: "autores", label: "Autores", kind: "group", count: distinct(books, "author") },
    { key: "editoriales", label: "Editoriales", kind: "group", count: distinct(books, "publisher") },
    { key: "guardados", label: "Guardados", kind: "saved", ...(savedCount > 0 ? { count: savedCount } : {}) },
  ]
}

/** Guardados de este catálogo: los ids de la lista que la tienda vende. */
export const savedInCatalog = (books: readonly { id: string }[], saved: ReadonlySet<string>) =>
  books.reduce((n, book) => n + (saved.has(book.id) ? 1 : 0), 0)

/** Tocar la categoría activa vuelve a las filas; otra, la selecciona. */
export const toggleCategory = (active: string | null, key: string): string | null =>
  active === key ? null : key

export type HomeView =
  | { kind: "rows" }
  | { kind: "collection"; slug: string }
  | { kind: "special"; view: SpecialView }

/** Qué muestra el inicio para la categoría activa. */
export function homeViewFor(active: string | null): HomeView {
  if (active === null) return { kind: "rows" }
  if (isSpecialView(active)) return { kind: "special", view: active }
  return COLLECTION_DEFINITIONS.some((c) => c.slug === active) ? { kind: "collection", slug: active } : { kind: "rows" }
}

/**
 * Teclado de la lista de pestañas (patrón ARIA «tabs»): ← → mueven el foco
 * en círculo, Inicio y Fin van a los extremos; otra tecla no hace nada.
 */
export function tabKeyTarget(index: number, key: string, length: number): number | null {
  if (length <= 0) return null
  if (key === "ArrowRight") return (index + 1) % length
  if (key === "ArrowLeft") return (index - 1 + length) % length
  if (key === "Home") return 0
  if (key === "End") return length - 1
  return null
}

export const tabId = (key: string) => `mn-tab-${key}`
export const HOME_PANEL_ID = "mn-panel"
