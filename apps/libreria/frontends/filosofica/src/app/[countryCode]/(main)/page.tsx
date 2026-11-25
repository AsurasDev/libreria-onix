import { storeDescription, storeName } from "@lib/store-brand"
import { Metadata } from "next"
import { listAllBooks } from "@modules/literaria/lib/data"
import FilosoficaHome from "@modules/filosofica/components/home/FilosoficaHome"
import { getDemandCounts } from "@modules/filosofica/data/demand"
import { toCardBook } from "@modules/filosofica/lib/card"

export const metadata: Metadata = {
  title: {
    absolute: `${storeName} — Librería · Bogotá`,
  },
  description: storeDescription,
}

// Inicio de Filosófica (épica #55): barra de categorías, filas y Top 10. Solo
// viajan al cliente los campos de la tarjeta.
export default async function Home(props: {
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params
  const books = (await listAllBooks(countryCode).catch(() => [])).map(toCardBook)
  const demand = await getDemandCounts(books.map((book) => book.id)).catch(() => ({}))

  return <FilosoficaHome books={books} demand={demand} countryCode={countryCode} />
}
