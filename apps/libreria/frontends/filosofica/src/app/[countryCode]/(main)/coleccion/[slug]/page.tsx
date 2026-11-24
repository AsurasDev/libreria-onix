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

// Copy from the approved design (docs/design/filosofica/coleccion.jsx).
const BLURBS: Record<string, string> = {
  antigua:
    "De los presocráticos a los estoicos. Los textos griegos y latinos con los que empezó la conversación.",
  moderna:
    "De Descartes a Nietzsche. El sujeto, la razón y la crítica en sus ediciones de referencia.",
  contemporanea:
    "Fenomenología, filosofía del lenguaje, existencialismo y lo que vino después. El siglo XX y lo que va del XXI.",
  etica:
    "Justicia, poder, violencia y comunidad. Textos para pensar cómo vivimos juntos.",
  latinoamericana:
    "Filosofía de la liberación, pedagogía crítica y pensamiento decolonial escrito desde América Latina.",
  estetica:
    "Arte, belleza y técnica. Ensayos sobre lo que vemos y cómo lo vemos.",
  ensayo:
    "Pensamiento en forma libre. Ensayos filosóficos breves para leer de una sentada y discutir largo.",
  nuevos:
    "Lo que acaba de llegar: traducciones recientes y autores que están pensando el presente.",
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
