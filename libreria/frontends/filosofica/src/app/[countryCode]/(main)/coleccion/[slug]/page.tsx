import { Metadata } from "next"
import { notFound } from "next/navigation"
import CollectionView from "@modules/literaria/templates/collection/CollectionView"
import {
  COLLECTION_DEFINITIONS,
  collectionDefinition,
  collectionsFromBooks,
  type Collection,
} from "@modules/literaria/data/books"
import {
  listAllBooks,
  listBooksByCategory,
} from "@modules/literaria/lib/data"

type Props = {
  params: Promise<{ countryCode: string; slug: string }>
}

const BLURBS: Record<string, string> = {
  ficcion:
    "Novelas, cuentos y formas a medio camino. La narrativa contemporánea en español, leída con cuidado.",
  poesia:
    "Lo que la prosa no puede decir. Poesía de distintas épocas y lugares, para descubrir otras formas de mirar y sentir.",
  ensayo:
    "Pensamiento que se lee como literatura. Ensayos sobre política, género, ciudad y vida cotidiana.",
  cronica:
    "El periodismo narrativo en su mejor momento. Cronistas que entran en la realidad y la cuentan despacio.",
  "editorial-indie":
    "Catálogos pequeños, decisiones grandes. Editoriales que apostaron antes de que sea evidente.",
  teatro:
    "Texto dramático contemporáneo. Para leer en voz alta o en silencio.",
  clasicos:
    "Los libros que sostienen. Aquellos que el tiempo decidió y todavía cumplen.",
  nuevos:
    "Lo que está pasando ahora. Voces que están armando el siglo.",
}

// Catálogo completo del bundle (coleccion.html?slug=todos): todos los libros + filtros
const CATALOG: Collection = {
  slug: "todos",
  name: ["Todos", "los", "libros"],
  short: "Todos los libros",
  count: 0,
  bg: "var(--bg)",
  fg: "var(--fg)",
  className: "",
}

const CATALOG_BLURB =
  "Todo lo que tenemos en este momento, sin curaduría de por medio. Filtrá por género, editorial o formato — o dejá que el azar decida."

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { countryCode, slug } = await props.params
  if (slug === CATALOG.slug) {
    return { title: "Catálogo completo", description: CATALOG_BLURB }
  }
  const c = collectionDefinition(slug)
  if (c) return { title: c.short, description: BLURBS[slug] || c.short }

  // Not a known collection: it only exists if published books carry that slug.
  // Otherwise the page is a 404, and its metadata must be the 404's own, never a
  // generic "Colección" that would replace the not-found title after hydration.
  const books = await listBooksByCategory(slug, countryCode)
  if (books.length === 0) notFound()
  const label = collectionsFromBooks(books).find((x) => x.slug === slug)?.short ?? slug
  return { title: label, description: BLURBS[slug] || label }
}

export default async function CollectionPage(props: Props) {
  const { countryCode, slug } = await props.params
  const isCatalog = slug === CATALOG.slug
  const index = isCatalog
    ? -1
    : COLLECTION_DEFINITIONS.findIndex((collection) => collection.slug === slug)
  let books: Awaited<ReturnType<typeof listAllBooks>>
  if (isCatalog) {
    books = await listAllBooks(countryCode).catch(() => [])
  } else {
    // Known collections stay reachable while empty; a fetch failure must surface
    // as an error instead of looking like an empty (or missing) collection.
    books = await listBooksByCategory(slug, countryCode)
  }

  const known = collectionDefinition(slug)
  const collection: Collection | undefined = isCatalog
    ? { ...CATALOG, count: books.length }
    : collectionsFromBooks(books).find((candidate) => candidate.slug === slug) ??
      (known ? { ...known, count: 0 } : undefined)
  if (!collection) notFound()

  const authorCount = new Set(books.map((b) => b.author).filter(Boolean)).size
  const publisherCount = new Set(books.map((b) => b.publisher).filter(Boolean)).size

  return (
    <CollectionView
      collection={collection}
      collectionIndex={index}
      books={books}
      authorCount={authorCount}
      publisherCount={publisherCount}
      blurb={
        isCatalog
          ? CATALOG_BLURB
          : BLURBS[slug] ||
            "Una selección hecha a mano por nuestro equipo de curaduría."
      }
      isCatalog={isCatalog}
    />
  )
}
