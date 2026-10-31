import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { FEATURED_BOOK_TAG, fetchBookQuotes } from "../../../lib/featured-books"

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  try {
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "product", fields: ["id", "metadata", "tags.value", "sales_channels.id"],
      filters: { status: "published" }, pagination: { take: 10000 },
    })
    const products = data.filter((product: any) => product.sales_channels?.some((channel: any) => req.publishable_key_context?.sales_channel_ids?.includes(channel.id)) && product.metadata?.catalog_sync_status === "ready" &&
      product.metadata?.directus_book_id && product.tags?.some((tag: any) => tag.value === FEATURED_BOOK_TAG))
    const quotes = await fetchBookQuotes([...new Set(products.map((p: any) => String(p.metadata.directus_book_id)))])
    // Public book availability and price are checked again by the storefront catalogue.
    const featured = products.map((p: any) => ({ product_id: p.id, quotes: quotes[String(p.metadata.directus_book_id)] ?? [] }))
      .filter((p: any) => p.quotes.length)
      .sort((a: any, b: any) => a.product_id.localeCompare(b.product_id))
    res.setHeader("Cache-Control", "no-store")
    res.json({ featured })
  } catch {
    req.scope.resolve(ContainerRegistrationKeys.LOGGER).error("No se pudieron consultar las citas destacadas de Directus")
    res.status(503).json({ message: "Las citas no están disponibles temporalmente" })
  }
}
