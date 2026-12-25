// Catalog (CollectionView) state that must survive opening a book and going Back.
//
// - Filters, sort and view live in the URL of the catalog's own history entry, so
//   Back returns to exactly that address. Only our own keys are touched; any other
//   query parameter is preserved.
// - How many titles were loaded and the scroll position live in sessionStorage,
//   tied to that exact URL and bounded, so a stale or tampered snapshot can never
//   render an unbounded catalog.
//
// Everything read back is validated against the values the current catalog offers.

export const CATALOG_SORTS = [
  "curated",
  "price-asc",
  "price-desc",
  "year-asc",
  "year-desc",
  "title",
] as const
export type CatalogSort = (typeof CATALOG_SORTS)[number]

export const CATALOG_VIEWS = ["grid", "list"] as const
export type CatalogView = (typeof CATALOG_VIEWS)[number]

export const CATALOG_ALL = "Todos"

export type CatalogFilters = {
  genre: string
  publisher: string
  format: string
  /** Author's country. */
  country: string
  /** Collection slug. */
  collection: string
  /** Free text over title, author and publisher ("" = none). */
  text: string
  /** Highest price in COP (0 = no limit). */
  maxPrice: number
}

export type CatalogViewState = {
  filters: CatalogFilters
  sort: CatalogSort
  view: CatalogView
}

export const CATALOG_DEFAULTS: CatalogViewState = {
  filters: {
    genre: CATALOG_ALL, publisher: CATALOG_ALL, format: CATALOG_ALL,
    country: CATALOG_ALL, collection: CATALOG_ALL, text: "", maxPrice: 0,
  },
  sort: "curated",
  view: "grid",
}

export const CATALOG_PARAMS = {
  genre: "genero",
  publisher: "editorial",
  format: "formato",
  country: "pais",
  collection: "coleccion",
  text: "buscar",
  maxPrice: "precio",
  sort: "orden",
  view: "vista",
} as const

export type CatalogOptions = {
  genres: readonly string[]
  publishers: readonly string[]
  formats: readonly string[]
  countries?: readonly string[]
  /** Collection slugs present in the catalog. */
  collections?: readonly string[]
  /** Filters only exist on the full catalog. */
  filterable: boolean
}

const MAX_PARAM_LENGTH = 200
export const MAX_SEARCH_TEXT = 80
const MAX_PRICE_LIMIT = 10_000_000

const pickParam = (params: URLSearchParams, key: string) => {
  const value = params.get(key)
  return value && value.length <= MAX_PARAM_LENGTH ? value : null
}

const oneOf = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T =>
  value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : fallback

const knownOption = (value: string | null, allowed: readonly string[]) =>
  value !== null && value !== CATALOG_ALL && allowed.includes(value) ? value : CATALOG_ALL

/** Search text as typed, bounded; whitespace-only means no search. */
export const cleanSearchText = (value: string | null) =>
  value === null ? "" : value.replace(/\s+/g, " ").trim().slice(0, MAX_SEARCH_TEXT)

const priceLimit = (value: string | null) => {
  if (value === null || !/^\d{1,8}$/.test(value)) return 0
  const n = Number(value)
  return n > 0 && n <= MAX_PRICE_LIMIT ? n : 0
}

/** Reads and validates the catalog state from a location search string. */
export const readCatalogState = (
  search: string,
  options: CatalogOptions
): CatalogViewState => {
  const params = new URLSearchParams(search)
  const filters = options.filterable
    ? {
        genre: knownOption(pickParam(params, CATALOG_PARAMS.genre), options.genres),
        publisher: knownOption(pickParam(params, CATALOG_PARAMS.publisher), options.publishers),
        format: knownOption(pickParam(params, CATALOG_PARAMS.format), options.formats),
        country: knownOption(pickParam(params, CATALOG_PARAMS.country), options.countries ?? []),
        collection: knownOption(pickParam(params, CATALOG_PARAMS.collection), options.collections ?? []),
        text: cleanSearchText(pickParam(params, CATALOG_PARAMS.text)),
        maxPrice: priceLimit(pickParam(params, CATALOG_PARAMS.maxPrice)),
      }
    : { ...CATALOG_DEFAULTS.filters }
  return {
    filters,
    sort: oneOf(pickParam(params, CATALOG_PARAMS.sort), CATALOG_SORTS, CATALOG_DEFAULTS.sort),
    view: oneOf(pickParam(params, CATALOG_PARAMS.view), CATALOG_VIEWS, CATALOG_DEFAULTS.view),
  }
}

/**
 * Returns `search` with the catalog keys rewritten for `state`. Defaults are omitted
 * and every unrelated parameter is kept untouched. Result starts with "?" or is "".
 */
export const writeCatalogSearch = (search: string, state: CatalogViewState): string => {
  const params = new URLSearchParams(search)
  const put = (key: string, value: string, fallback: string) => {
    if (value === fallback) params.delete(key)
    else params.set(key, value)
  }
  put(CATALOG_PARAMS.genre, state.filters.genre, CATALOG_ALL)
  put(CATALOG_PARAMS.publisher, state.filters.publisher, CATALOG_ALL)
  put(CATALOG_PARAMS.format, state.filters.format, CATALOG_ALL)
  put(CATALOG_PARAMS.country, state.filters.country ?? CATALOG_ALL, CATALOG_ALL)
  put(CATALOG_PARAMS.collection, state.filters.collection ?? CATALOG_ALL, CATALOG_ALL)
  put(CATALOG_PARAMS.text, cleanSearchText(state.filters.text ?? ""), "")
  put(CATALOG_PARAMS.maxPrice, String(state.filters.maxPrice || 0), "0")
  put(CATALOG_PARAMS.sort, state.sort, CATALOG_DEFAULTS.sort)
  put(CATALOG_PARAMS.view, state.view, CATALOG_DEFAULTS.view)
  const next = params.toString()
  return next ? `?${next}` : ""
}

/** Same query regardless of parameter order. */
export const sameSearch = (a: string, b: string) => {
  const sorted = (s: string) => {
    const p = new URLSearchParams(s)
    p.sort()
    return p.toString()
  }
  return sorted(a) === sorted(b)
}

// --- Loaded amount and scroll position ------------------------------------------

export const CATALOG_SNAPSHOT_PREFIX = "catalog-view:"
/** Snapshots older than this are ignored. */
export const SNAPSHOT_TTL_MS = 30 * 60 * 1000

export type CatalogSnapshot = { search: string; limit: number; scrollY: number; savedAt: number }

export const catalogSnapshotKey = (pathname: string) => CATALOG_SNAPSHOT_PREFIX + pathname

export const serializeCatalogSnapshot = (snapshot: CatalogSnapshot) => JSON.stringify(snapshot)

/**
 * Validates a stored snapshot for the current URL. Returns the amount of titles to
 * render (a whole number of pages, at least one page, never above the available
 * titles) and the scroll offset; null when unusable.
 */
export const parseCatalogSnapshot = (
  raw: string | null,
  expected: { search: string; pageSize: number; available: number; now: number }
): { limit: number; scrollY: number } | null => {
  if (!raw || raw.length > 1000) return null
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!data || typeof data !== "object") return null
  const { search, limit, scrollY, savedAt } = data as Record<string, unknown>
  if (typeof search !== "string" || !sameSearch(search, expected.search)) return null
  if (typeof savedAt !== "number" || !Number.isFinite(savedAt)) return null
  if (savedAt > expected.now || expected.now - savedAt > SNAPSHOT_TTL_MS) return null
  if (typeof limit !== "number" || !Number.isFinite(limit) || limit < 1) return null
  if (typeof scrollY !== "number" || !Number.isFinite(scrollY) || scrollY < 0) return null
  const page = Math.max(1, Math.floor(expected.pageSize))
  // Clamp to the actual catalog, not an arbitrary page count: returning after
  // browsing beyond 240 titles must preserve the same loaded results.
  const cap = Math.max(page, expected.available)
  const pages = Math.ceil(Math.min(limit, cap) / page)
  return { limit: Math.max(page, Math.min(pages * page, cap)), scrollY: Math.floor(scrollY) }
}
