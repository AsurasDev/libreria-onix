import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { FEATURED_BOOK_TAG, fetchBookQuotes } from "../../../lib/featured-books"

type FeaturedProduct = {
  id: string
  metadata?: Record<string, unknown> | null
  tags?: Array<{ value: string }> | null
  sales_channels?: Array<{ id: string }> | null
}

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  try {
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "product", fields: ["id", "metadata", "tags.value", "sales_channels.id"],
      filters: { status: "published" }, pagination: { take: 10000 },
    })
    const products = (data as FeaturedProduct[]).filter((product) => product.sales_channels?.some((channel) => req.publishable_key_context?.sales_channel_ids?.includes(channel.id)) && product.metadata?.catalog_sync_status === "ready" &&
      product.metadata?.directus_book_id && product.tags?.some((tag) => tag.value === FEATURED_BOOK_TAG))
    const quotes = await fetchBookQuotes([...new Set(products.map((p) => String(p.metadata!.directus_book_id)))])
    // Public book availability and price are checked again by the storefront catalogue.
    const featured = products.map((p) => ({ product_id: p.id, quotes: quotes[String(p.metadata!.directus_book_id)] ?? [] }))
      .filter((p) => p.quotes.length)
      .sort((a, b) => a.product_id.localeCompare(b.product_id))
    res.setHeader("Cache-Control", "no-store")
    res.json({ featured })
  } catch {
    req.scope.resolve(ContainerRegistrationKeys.LOGGER).error("No se pudieron consultar las citas destacadas de Directus")
    res.status(503).json({ message: "Las citas no están disponibles temporalmente" })
  }
}
