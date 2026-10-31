import { notFound, permanentRedirect } from "next/navigation"
import { getBookByHandle } from "@modules/literaria/lib/data"

type Props = { params: Promise<{ countryCode: string; handle: string }> }

export default async function LegacyProductPage({ params }: Props) {
  const { countryCode, handle } = await params
  const book = await getBookByHandle(handle, countryCode)
  if (!book) notFound()
  permanentRedirect(`/producto/${book.slug}`)
}
