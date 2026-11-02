import { storeName } from "@lib/store-brand"
import { Metadata } from "next"
import { getWishlist } from "@lib/data/wishlist"
import { retrieveCustomer } from "@lib/data/customer"
import { listBooksByIds } from "@modules/literaria/lib/data"
import { toAccountEntry } from "@modules/literaria/lib/account-lists"
import { AccountSaved } from "@modules/literaria/templates/account/AccountSaved"

export const metadata: Metadata = {
  title: "Guardados",
  description: `Los libros que guardaste en ${storeName} para leer después.`,
}

export default async function SavedPage(props: {
  params: Promise<{ countryCode: string }>
  searchParams: Promise<{ offset?: string }>
}) {
  if (!await retrieveCustomer()) return null
  const { countryCode } = await props.params
  const parsed = Number((await props.searchParams).offset ?? 0)
  const offset = Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0
  const page = await getWishlist("saved", offset)
  if (!page) return null

  const books = await listBooksByIds(page.items.map(item => item.product_id), countryCode)
  const byId = new Map(books.map(book => [book.id, book]))
  const entries = page.items.map(item => toAccountEntry(item, byId.get(item.product_id)))

  return (
    <AccountSaved
      entries={entries}
      countryCode={countryCode}
      prevHref={offset > 0 ? `/account/saved?offset=${Math.max(0, offset - page.limit)}` : null}
      nextHref={offset + page.limit < page.count ? `/account/saved?offset=${offset + page.limit}` : null}
    />
  )
}
