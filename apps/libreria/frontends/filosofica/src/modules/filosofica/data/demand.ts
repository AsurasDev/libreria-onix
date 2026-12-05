import "server-only"

import { getInterestCounts } from "@lib/data/wishlist"
import { demandBatches, type DemandCounts } from "../lib/top10"

/**
 * Demanda pública de todo el catálogo listado para el Top 10. La ruta acepta
 * 100 ids por consulta, así que se pide por lotes en paralelo; un lote que
 * falla cuenta como sin demanda y el ranking desempata por novedad.
 */
export async function getDemandCounts(ids: readonly string[]): Promise<DemandCounts> {
  const parts = await Promise.all(demandBatches(ids).map((batch) => getInterestCounts(batch).catch(() => ({}))))
  return Object.assign({}, ...parts)
}
