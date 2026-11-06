import { listProducts } from "@lib/data/products"
import { productToBook } from "@modules/literaria/lib/book-adapter"
import { getSiteURL } from "@lib/util/env"

export const dynamic = "force-dynamic"
const escapeXml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;")

export async function GET() {
  const base = getSiteURL().replace(/\/$/, "")
  const { response } = await listProducts({ countryCode: "co", fetchAll: true, anonymous: true,
    queryParams: { fields: "id,title,handle,+metadata,*variants.calculated_price" },
  })
  const paths = ["/", "/coleccion/todos", "/autor", "/editorial",
    ...response.products.map((product) => `/producto/${productToBook(product).slug}`)]
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    Array.from(new Set(paths)).map((path) => `<url><loc>${escapeXml(base + path)}</loc></url>`).join("\n") + "\n</urlset>\n"
  // An explicit body length also terminates XML delivery through the edge proxy.
  return new Response(xml, { headers: {
    "Content-Type": "application/xml; charset=utf-8",
    "Content-Length": String(Buffer.byteLength(xml)),
    "Cache-Control": "public, max-age=0, s-maxage=300, must-revalidate",
  } })
}
