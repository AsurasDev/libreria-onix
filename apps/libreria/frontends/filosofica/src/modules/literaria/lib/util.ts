export const fmtCOP = (n: number) =>
  new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(n)

const DIACRITICS = /[̀-ͯ]/g

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(DIACRITICS, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")

export const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(DIACRITICS, "")

/** ISBN without hyphens, spaces or other punctuation (X check digit kept, lower-cased). */
export const normIsbn = (s: string) => s.replace(/[^0-9xX]/g, "").toLowerCase()

/**
 * Query that can only be (part of) an ISBN: digits, hyphens/spaces and an X check digit.
 * Returns the normalized digits, or "" when the query is regular text or too short to be meaningful.
 */
export const isbnQuery = (q: string) => {
  const trimmed = q.trim().replace(/^isbn[:\s-]*/i, "")
  if (!/^[0-9][0-9xX\s.\-–—]*$/.test(trimmed)) return ""
  const digits = normIsbn(trimmed)
  return digits.length >= 6 ? digits : ""
}

/** 0 when no match; exact ISBN scores highest, then prefix, then partial. */
export const isbnScore = (isbn: string | undefined, q: string) => {
  const wanted = isbnQuery(q)
  const own = normIsbn(isbn || "")
  if (!wanted || !own) return 0
  if (own === wanted) return 100
  if (own.startsWith(wanted)) return 60
  return own.includes(wanted) ? 30 : 0
}

export const padNum = (n: number | string, width = 2) =>
  String(n).padStart(width, "0")
