// Cálculos puros del desplazamiento horizontal de las filas y barras del
// inicio (docs/design/filosofica/minimal.jsx: useHoverScroll, MnRow). Sin DOM,
// para probarlos con node --test; el hook y ScrollRow los aplican.

import { ROW_PAGE_RATIO } from "../home-config"

export type ScrollMetrics = {
  scrollLeft: number
  clientWidth: number
  scrollWidth: number
}

export type ScrollEdges = { start: boolean; end: boolean }

export type ScrollDirection = -1 | 1

/** Margen en px para considerar que la fila ya está en un extremo. */
export const EDGE_TOLERANCE_PX = 8
/** Px por fotograma del desplazamiento continuo al pasar el ratón por una flecha. */
export const HOVER_SPEED_PX = 8

/** Lo más que se puede desplazar la fila; 0 cuando todo cabe. */
export const maxScroll = ({ clientWidth, scrollWidth }: ScrollMetrics) =>
  Math.max(0, scrollWidth - clientWidth)

/**
 * Qué flechas se deshabilitan: «start» al principio y «end» al final. Una fila
 * que cabe entera tiene los dos extremos.
 */
export const scrollEdges = (metrics: ScrollMetrics, tolerance = EDGE_TOLERANCE_PX): ScrollEdges => ({
  start: metrics.scrollLeft < tolerance,
  end: metrics.scrollLeft + metrics.clientWidth >= metrics.scrollWidth - tolerance,
})

/**
 * Un fotograma del desplazamiento continuo: la nueva posición, acotada a
 * [0, max], y si ya llegó al extremo hacia el que avanza.
 */
export const hoverStep = (position: number, direction: ScrollDirection, max: number, speed = HOVER_SPEED_PX) => {
  const next = Math.max(0, Math.min(max, position + direction * speed))
  return { position: next, done: direction < 0 ? next <= 0 : next >= max }
}

/** Lo que avanza un clic en una flecha: ~85 % del ancho visible. */
export const pageDelta = (clientWidth: number, direction: ScrollDirection, ratio = ROW_PAGE_RATIO) =>
  direction * clientWidth * ratio
