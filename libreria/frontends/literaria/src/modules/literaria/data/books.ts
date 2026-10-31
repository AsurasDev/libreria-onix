export type BookSupplyOption = {
  variantId: string
  supplyType: "local" | "supplier"
  originalPriceReference?: Book["originalPriceReference"]
  price: number
  stock: number
  allowBackorder: boolean
  leadDays?: number
  supplyOrigin?: "import" | "domestic" | "unknown"
}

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
  color: string
  fg: string
  isbn: string
  format: string
  lang: string
  weight: number
  supplyType?: "local" | "supplier"
  supplyOptions?: BookSupplyOption[]
  /** Where the store gets the book from, as the backend reports it; null when unknown. */
  origin?: "local" | "import" | null
  importStage?: "evaluacion" | "camino" | "local" | null
  /** Whether "Me interesa que lo traigan" may be offered (imported and not arrived yet). */
  interestAllowed?: boolean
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

export const COLLECTION_DEFINITIONS: CollectionDefinition[] = [
  { slug: "ficcion", name: ["Ficción", " contemporánea"], short: "Ficción contemporánea", bg: "#E0563A", fg: "#0F0F10", className: "c1" },
  { slug: "poesia", name: ["Poesía"], short: "Poesía", bg: "#D9C58A", fg: "#0F0F10", className: "c2" },
  { slug: "ensayo", name: ["Ensayo"], short: "Ensayo", bg: "#A9B8A0", fg: "#0F0F10", className: "c3" },
  { slug: "cronica", name: ["Crónica"], short: "Crónica", bg: "#1C1815", fg: "#F5F1E8", className: "c4" },
  { slug: "editorial-indie", name: ["Editorial", " independiente"], short: "Editorial independiente", bg: "#F5F1E8", fg: "#0F0F10", className: "c5" },
  { slug: "teatro", name: ["Teatro"], short: "Teatro", bg: "#7A5C3E", fg: "#F5F1E8", className: "c6" },
  { slug: "clasicos", name: ["Clásicos", " del", " siglo XX"], short: "Clásicos del siglo XX", bg: "#3F5A4A", fg: "#F5F1E8", className: "c7" },
  { slug: "nuevos", name: ["Nuevos", " autores"], short: "Nuevos autores", bg: "#E0563A", fg: "#F5F1E8", className: "c8" },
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
