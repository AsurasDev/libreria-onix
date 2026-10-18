import type { MetadataRoute } from "next"
import { listProducts } from "@lib/data/products"
import { productToBook } from "@modules/literaria/lib/book-adapter"
import { getSiteURL } from "@lib/util/env"

export const dynamic = "force-dynamic"

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getSiteURL().replace(/\/$/, "")
  const { response } = await listProducts({ countryCode: "co", fetchAll: true, anonymous: true })
  return [
    ...["/", "/coleccion/todos", "/autor", "/editorial"].map(path => ({ url: `${base}${path}` })),
    ...response.products.map(product => ({ url: `${base}/producto/${productToBook(product).slug}` })),
  ]
}
