import "server-only"
import { descriptionHtml } from "./description-html"

export type FeaturedQuotes = { product_id: string; quotes: { id: string; content: string }[] }
export async function getFeaturedBooks(): Promise<FeaturedQuotes[]> {
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL}/store/featured-books`, {
      headers: { "x-publishable-api-key": process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? "" },
      cache: "no-store", signal: AbortSignal.timeout(12000),
    })
    if (!response.ok) throw new Error(`Citas HTTP ${response.status}`)
    const { featured } = await response.json() as { featured: FeaturedQuotes[] }
    return featured.map((item) => ({ ...item, quotes: item.quotes.map((quote) => ({ ...quote, content: descriptionHtml(quote.content) }))
      .filter((quote) => quote.content.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim()) })).filter((item) => item.quotes.length)
  } catch {
    console.warn("[featured-books] No se pudieron consultar los destacados")
    return []
  }
}
