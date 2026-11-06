import { Metadata } from "next"
import { Suspense } from "react"
import SearchView from "@modules/literaria/templates/search/SearchView"
import {
  getAllAuthors,
  getAllPublishers,
  listAllBooks,
} from "@modules/literaria/lib/data"
import { collectionsFromBooks } from "@modules/literaria/data/books"

export const metadata: Metadata = {
  title: "Búsqueda",
  description:
    "Buscamos en libros, autores, editoriales, colecciones, países, ciudades, años, géneros — en todo.",
}

type Props = {
  params: Promise<{ countryCode: string }>
}

export default async function SearchPage(props: Props) {
  const { countryCode } = await props.params
  const [books, authors, publishers] = await Promise.all([
    listAllBooks(countryCode).catch(() => []),
    getAllAuthors(),
    getAllPublishers(),
  ])
  return (
    <Suspense fallback={null}>
      <SearchView
        books={books}
        authors={authors}
        publishers={publishers}
        collections={collectionsFromBooks(books)}
      />
    </Suspense>
  )
}
