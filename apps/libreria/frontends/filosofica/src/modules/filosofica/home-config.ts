// Options of the Filosófica home. The prototype exposed them in a tweaks panel
// (docs/design/filosofica/shared.jsx, TWEAKS_DEFAULTS); here they are fixed
// constants, so changing the look is a reviewed code change.

export type CategoryStyle = "fichas" | "texto"
export type CategoryLines = 1 | 2
export type TopNumbers = "contorno" | "solido"
export type CardHover = "ficha" | "zoom"

export type HomeConfig = {
  /** Category bar: faceted tiles or plain text. */
  categoryStyle: CategoryStyle
  /** Category bar rows: 2 flows by columns with lateral scroll. */
  categoryLines: CategoryLines
  /** Top 10 numbers: outlined (default) or solid ink. */
  topNumbers: TopNumbers
  /** Card on hover/focus: grows and shows a short sheet, or only grows. */
  cardHover: CardHover
  showTop10: boolean
}

export const HOME_CONFIG: Readonly<HomeConfig> = Object.freeze({
  categoryStyle: "fichas",
  categoryLines: 2,
  topNumbers: "contorno",
  cardHover: "ficha",
  showTop10: true,
})

/** Collections with a row on the default view, in this order (minimal.jsx, MN_ROWS). */
export const HOME_ROW_COLLECTIONS: readonly string[] = Object.freeze([
  "contemporanea",
  "moderna",
  "antigua",
  "etica",
  "latinoamericana",
  "ensayo",
])

/** A collection row needs at least this many books to be shown: every home collection with titles has its row, as in the design. */
export const MIN_ROW_BOOKS = 1
/** Top 10 length. */
export const TOP_SIZE = 10
/** Hover wait before an author or publisher becomes the selection. */
export const PICK_HOVER_DELAY_MS = 140
/** Share of the row width an arrow click advances. */
export const ROW_PAGE_RATIO = 0.85

/**
 * Classes of the home root, as the design names them (minimal.css):
 * mn-cats-2, mn-cats-text, mn-top-solid and mn-hover-zoom.
 */
export function homeConfigClasses(config: HomeConfig = HOME_CONFIG): string[] {
  const classes: string[] = []
  if (config.categoryLines === 2) classes.push("mn-cats-2")
  if (config.categoryStyle === "texto") classes.push("mn-cats-text")
  if (config.topNumbers === "solido") classes.push("mn-top-solid")
  if (config.cardHover === "zoom") classes.push("mn-hover-zoom")
  return classes
}
