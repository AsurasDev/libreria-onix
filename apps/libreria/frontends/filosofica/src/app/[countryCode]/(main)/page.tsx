import { storeName } from "@lib/store-brand"
import { Metadata } from "next"
import { getFeaturedBooks } from "@modules/literaria/lib/featured-books"
import Hero from "@modules/literaria/templates/home/Hero"
import Featured from "@modules/literaria/templates/home/Featured"
import Catalog from "@modules/literaria/templates/home/Catalog"
import Manifesto from "@modules/literaria/templates/home/Manifesto"
import Collections from "@modules/literaria/templates/home/Collections"
import Marquee from "@modules/literaria/components/Marquee"
import { listAllBooks } from "@modules/literaria/lib/data"
import { collectionsWithKnown } from "@modules/literaria/data/books"
import { getStoreTexts } from "@modules/literaria/data/store-texts"

export const metadata: Metadata = {
  title: {
    absolute: `${storeName} — Librería · Bogotá`,
  },
  description:
    "Librería online de ficción, ensayo y poesía de distintas épocas y lugares. Envíos a toda Colombia.",
}

export default async function Home(props: {
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params

  const [texts, real, editorial] = await Promise.all([
    getStoreTexts(),
    listAllBooks(countryCode).catch(() => []),
    getFeaturedBooks(),
  ])
  const books = real
  const featured = editorial.flatMap((item) => {
    const book = books.find((candidate) => candidate.id === item.product_id)
    return book ? [{ book, quotes: item.quotes }] : []
  })
  const collections = collectionsWithKnown(books)
  // Send only the rows each home filter can display, keeping full catalog counts.
  const counts: Record<string, number> = { Todo: books.length }
  const unclassified = { shown: 0 }
  const preview = books.filter(book => {
    if (!book.genre) return ++unclassified.shown <= 8
    counts[book.genre] = (counts[book.genre] ?? 0) + 1
    return counts[book.genre] <= 8
  }).map(({ description: _description, subjects: _subjects, territories: _territories, ...book }) => book)

  return (
    <div className="page-home">
      <Hero texts={texts} catalogCount={books.length} />
      <Marquee />
      {featured.map(({ book, quotes }) => <Featured key={book.id} book={book} quotes={quotes} countryCode={countryCode} />)}
      <Catalog books={preview} counts={counts} density="comfy" />
      <Manifesto text={texts.manifesto_text} />
      <Collections countryCode={countryCode} collections={collections} catalogCount={books.length} />
    </div>
  )
}
