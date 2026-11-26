// Selección pura de las filas por colección de la vista por defecto del
// inicio (épica #55, decisión 2; docs/design/filosofica/minimal.jsx, MN_ROWS).

import { collectionDefinition } from "@modules/literaria/data/books"
import { HOME_ROW_COLLECTIONS, MIN_ROW_BOOKS } from "../home-config"

export type HomeRow<T> = { slug: string; title: string; href: string; books: T[] }

/**
 * Una fila por colección del inicio, en el orden de HOME_ROW_COLLECTIONS, solo
 * si tiene al menos MIN_ROW_BOOKS libros.
 */
export function homeRows<T extends { collection?: string }>(
  books: readonly T[],
  slugs: readonly string[] = HOME_ROW_COLLECTIONS,
  minBooks = MIN_ROW_BOOKS,
): HomeRow<T>[] {
  return slugs.flatMap((slug) => {
    const definition = collectionDefinition(slug)
    const inRow = books.filter((book) => book.collection === slug)
    if (!definition || inRow.length < minBooks) return []
    return [{ slug, title: definition.short, href: `/coleccion/${slug}`, books: inRow }]
  })
}
