// Result-type tabs of the search page. Pure helpers so the selection rules can be
// unit-tested without rendering: a tab that no longer has matches for the current
// query is never left active (and disabled) hiding the matches of other types.

export const SEARCH_FILTERS = [
  "todos",
  "libros",
  "autores",
  "editoriales",
  "colecciones",
] as const

export type SearchFilter = (typeof SEARCH_FILTERS)[number]

export type SearchCounts = {
  total: number
  books: number
  authors: number
  publishers: number
  collections: number
}

const COUNT_KEY: Record<SearchFilter, keyof SearchCounts> = {
  todos: "total",
  libros: "books",
  autores: "authors",
  editoriales: "publishers",
  colecciones: "collections",
}

export const isSearchFilter = (value: unknown): value is SearchFilter =>
  typeof value === "string" && (SEARCH_FILTERS as readonly string[]).includes(value)

export const searchFilterCount = (filter: SearchFilter, counts: SearchCounts) =>
  counts[COUNT_KEY[filter]] ?? 0

/** The tab that is actually shown: an empty specific tab falls back to "todos". */
export const resolveSearchFilter = (
  filter: SearchFilter,
  counts: SearchCounts
): SearchFilter =>
  filter !== "todos" && isSearchFilter(filter) && searchFilterCount(filter, counts) > 0
    ? filter
    : "todos"

/** The active tab stays operable; only empty, inactive tabs are disabled. */
export const isSearchFilterDisabled = (
  filter: SearchFilter,
  active: SearchFilter,
  counts: SearchCounts
) => filter !== active && searchFilterCount(filter, counts) === 0
