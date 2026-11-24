export type Book = {
  /** Stable unique Medusa product id; never derived from a hash. */
  id: string
  slug: string
  title: string
  subtitle?: string
  author: string
  publisher: string
  year: number
  country: string
  pages: number
  genre: string
  collection: string
  price: number
  originalPriceReference?: { amount: number; currency: string; cop_per_unit: number; rate_date: string }
  oldPrice?: number
  stock: number
  allowBackorder?: boolean
  leadDays?: number
  supplyOrigin?: "import" | "domestic" | "unknown"
  /** Where the store gets the book from, as the backend reports it; null when unknown. */
  origin?: "local" | "import" | null
  importStage?: "evaluacion" | "camino" | "local" | null
  /** Whether "Me interesa que lo traigan" may be offered (imported and not arrived yet). */
  interestAllowed?: boolean
  color: string
  fg: string
  isbn: string
  format: string
  lang: string
  weight: number
  variantId?: string
  description?: string
  subjects?: string[]
  conditionDescription?: string
  used?: boolean
  imageUrls?: string[]
  coverUrl?: string
  height?: number
  width?: number
  edition?: string
  audience?: string
  territories?: string[]
}

export type Author = {
  slug: string
  name: string
  country?: string
  born?: number
  died?: number
  bio?: string
  image?: string
}

export type Publisher = {
  slug: string
  name: string
  city?: string
  since?: number
  type?: string
  blurb?: string
  logo?: string
}

export type Collection = {
  slug: string
  name: string[]
  short: string
  count: number
  bg: string
  fg: string
  className: string
}

export type CollectionDefinition = Omit<Collection, "count">

// Filosófica only sells philosophy: the eight collections of the approved design
// (docs/design/filosofica/shared.jsx), in the order the home category bar shows them.
export const COLLECTION_DEFINITIONS: CollectionDefinition[] = [
  { slug: "antigua", name: ["Filosofía", " antigua"], short: "Filosofía antigua", bg: "#C2914F", fg: "#1E1A16", className: "c1" },
  { slug: "moderna", name: ["Filosofía", " moderna"], short: "Filosofía moderna", bg: "#8FA3B0", fg: "#1E1A16", className: "c2" },
  { slug: "contemporanea", name: ["Pensamiento", " contemporáneo"], short: "Pensamiento contemporáneo", bg: "#C8714A", fg: "#1E1A16", className: "c3" },
  { slug: "etica", name: ["Ética", " y política"], short: "Ética y política", bg: "#A3A27A", fg: "#1E1A16", className: "c4" },
  { slug: "latinoamericana", name: ["Pensamiento", " latinoamericano"], short: "Pensamiento latinoamericano", bg: "#C98F86", fg: "#1E1A16", className: "c5" },
  { slug: "estetica", name: ["Estética"], short: "Estética", bg: "#A8A196", fg: "#1E1A16", className: "c6" },
  { slug: "ensayo", name: ["Ensayo"], short: "Ensayo", bg: "#D9644E", fg: "#1E1A16", className: "c7" },
  { slug: "nuevos", name: ["Novedades"], short: "Novedades", bg: "#93A48A", fg: "#1E1A16", className: "c8" },
]

const DEFAULT_COLLECTION_COLORS = {
  bg: "#F5F1E8",
  fg: "#0F0F10",
  className: "",
}

export const collectionLabel = (slug: string) =>
  slug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")

export const collectionDefinition = (
  slug: string
): CollectionDefinition | undefined =>
  COLLECTION_DEFINITIONS.find((collection) => collection.slug === slug)

/** Known collections (even when empty) followed by any extra collection present in the catalog. */
export const collectionsWithKnown = (books: Book[]): Collection[] => {
  const withBooks = collectionsFromBooks(books)
  const counts = new Map(withBooks.map((c) => [c.slug, c.count]))
  const known = COLLECTION_DEFINITIONS.map((definition) => ({
    ...definition,
    count: counts.get(definition.slug) ?? 0,
  }))
  const extra = withBooks.filter((c) => !collectionDefinition(c.slug))
  return [...known, ...extra]
}

export const collectionsFromBooks = (books: Book[]): Collection[] => {
  const counts = new Map<string, number>()
  for (const book of books) {
    if (!book.collection) continue
    counts.set(book.collection, (counts.get(book.collection) ?? 0) + 1)
  }

  return Array.from(counts.entries()).map(([slug, count]) => {
    const definition = collectionDefinition(slug)
    const label = collectionLabel(slug)
    return {
      ...(definition ?? {
        slug,
        name: [label],
        short: label,
        ...DEFAULT_COLLECTION_COLORS,
      }),
      count,
    }
  })
}
