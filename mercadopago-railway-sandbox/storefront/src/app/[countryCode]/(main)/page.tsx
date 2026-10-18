import { Metadata } from "next"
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
    absolute: "Literaria — Librería independiente · Bogotá",
  },
  description:
    "Librería online de ficción, ensayo y poesía de distintas épocas y lugares. Envíos a toda Colombia.",
}

export default async function Home(props: {
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params

  const [texts, real] = await Promise.all([
    getStoreTexts(),
    listAllBooks(countryCode).catch(() => []),
  ])
  const books = real
  const featured = books[0]
  const collections = collectionsWithKnown(books)
  // Send only the rows each home filter can display, keeping full catalog counts.
  const counts: Record<string, number> = { Todo: books.length }
  const unclassified = { shown: 0 }
  const preview = books.filter(book => {
    if (!book.genre) return ++unclassified.shown <= 8
    counts[book.genre] = (counts[book.genre] ?? 0) + 1
    return counts[book.genre] <= 8
  }).map(({description, subjects, territories, ...book}) => book)

  return (
    <div className="page-home">
      <Hero texts={texts} catalogCount={books.length} />
      <Marquee />
      {featured ? <Featured book={featured} countryCode={countryCode} /> : null}
      <Catalog books={preview} counts={counts} density="comfy" />
      <Manifesto text={texts.manifesto_text} />
      <Collections countryCode={countryCode} collections={collections} />
    </div>
  )
}
