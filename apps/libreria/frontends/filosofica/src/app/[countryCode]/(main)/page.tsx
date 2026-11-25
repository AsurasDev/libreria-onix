import { storeDescription, storeName } from "@lib/store-brand"
import { Metadata } from "next"
import { getAllAuthors, getAllPublishers, listAllBooks } from "@modules/literaria/lib/data"
import FilosoficaHome from "@modules/filosofica/components/home/FilosoficaHome"
import { getDemandCounts } from "@modules/filosofica/data/demand"
import { toCardBook } from "@modules/filosofica/lib/card"
import { toGroupPages, type GroupPage } from "@modules/filosofica/lib/groups"

export const metadata: Metadata = {
  title: {
    absolute: `${storeName} — Librería · Bogotá`,
  },
  description: storeDescription,
}

/** Slug y nombre de las páginas de autor o editorial; un fallo deja la lista vacía. */
async function loadGroupPages(load: () => Promise<GroupPage[]>): Promise<GroupPage[]> {
  try {
    return toGroupPages(await load())
  } catch {
    return []
  }
}

// Inicio de Filosófica (épica #55): barra de categorías, filas y Top 10. Solo
// viajan al cliente los campos de la tarjeta y el slug y el nombre de las
// páginas de autor y editorial.
export default async function Home(props: {
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params
  const books = (await listAllBooks(countryCode).catch(() => [])).map(toCardBook)
  const [demand, autores, editoriales] = await Promise.all([
    getDemandCounts(books.map((book) => book.id)).catch(() => ({})),
    loadGroupPages(getAllAuthors),
    loadGroupPages(getAllPublishers),
  ])

  return <FilosoficaHome books={books} demand={demand} countryCode={countryCode} groupPages={{ autores, editoriales }} />
}
