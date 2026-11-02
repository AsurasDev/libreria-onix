import { storeName } from "@lib/store-brand"
import { Metadata } from "next"
import { notFound } from "next/navigation"
import { getWishlist } from "@lib/data/wishlist"
import { retrieveCustomer } from "@lib/data/customer"
import { INTEREST_ENABLED } from "@lib/wishlist-config"
import { listBooksByIds } from "@modules/literaria/lib/data"
import { toAccountEntry } from "@modules/literaria/lib/account-lists"
import { AccountImportInterest } from "@modules/literaria/templates/account/AccountImportInterest"

export const metadata: Metadata = {
  title: "Quiero que lo traigan",
  description: `Los libros importados que te gustaría encontrar en stock local en ${storeName}.`,
}

export default async function ImportInterestPage(props: {
  params: Promise<{ countryCode: string }>
  searchParams: Promise<{ offset?: string }>
}) {
  if (!INTEREST_ENABLED) notFound()
  if (!await retrieveCustomer()) return null
  const { countryCode } = await props.params
  const parsed = Number((await props.searchParams).offset ?? 0)
  const offset = Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0
  const page = await getWishlist("interest", offset)
  if (!page) return null

  const books = await listBooksByIds(page.items.map(item => item.product_id), countryCode)
  const byId = new Map(books.map(book => [book.id, book]))
  const entries = page.items.map(item => toAccountEntry(item, byId.get(item.product_id)))

  return (
    <AccountImportInterest
      entries={entries}
      prevHref={offset > 0 ? `/account/import-interest?offset=${Math.max(0, offset - page.limit)}` : null}
      nextHref={offset + page.limit < page.count ? `/account/import-interest?offset=${offset + page.limit}` : null}
    />
  )
}
