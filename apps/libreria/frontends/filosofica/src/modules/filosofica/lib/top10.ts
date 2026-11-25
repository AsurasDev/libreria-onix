// Ranking del Top 10 del inicio (épica #55, decisión 1). Función pura y
// aislada: cuando haya datos de ventas se sustituye solo este archivo.

import { TOP_SIZE } from "../home-config"

/** Demanda pública por id de producto, tal como la devuelve /store/interest-counts. */
export type DemandCounts = Record<string, number>

/** /store/interest-counts acepta como máximo 100 ids por consulta. */
export const DEMAND_BATCH_SIZE = 100

/** Ids únicos y no vacíos en lotes que la ruta acepta. */
export function demandBatches(ids: readonly string[], size = DEMAND_BATCH_SIZE): string[][] {
  const unique = Array.from(new Set(ids.filter((id) => typeof id === "string" && id.length > 0)))
  const batches: string[][] = []
  for (let i = 0; i < unique.length; i += size) batches.push(unique.slice(i, i + size))
  return batches
}

type RankedBook = { id: string; year?: number }

const demandOf = (counts: DemandCounts, id: string) => {
  const value = counts[id]
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0
}

const yearOf = (book: RankedBook) =>
  typeof book.year === "number" && Number.isFinite(book.year) ? book.year : 0

/**
 * Top 10: más demanda real primero; a igual demanda, el más nuevo (año de
 * edición); a igual año se conserva el orden del catálogo. Es la única pieza
 * que conoce el criterio, para sustituirla cuando haya datos de ventas.
 */
export function rankTop10<T extends RankedBook>(books: readonly T[], counts: DemandCounts, size = TOP_SIZE): T[] {
  return books
    .map((book, index) => ({ book, index, demand: demandOf(counts, book.id), year: yearOf(book) }))
    .sort((a, b) => b.demand - a.demand || b.year - a.year || a.index - b.index)
    .slice(0, Math.max(0, size))
    .map(({ book }) => book)
}

