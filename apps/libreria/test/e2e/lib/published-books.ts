/**
 * Real-catalog helper for the E2E suite. It mirrors the storefront's public gating
 * (frontends/literaria/src/modules/literaria/lib/book-adapter.ts, isPublicCatalogProduct):
 * a book is public only when metadata.catalog_sync_status === "ready" AND one of its
 * variants has a positive calculated price in COP. Prices only exist when products
 * are queried for the Colombian region, so the region is resolved first and the
 * whole catalog is paginated.
 */
export type ApiBook = {
  title: string
  handle: string
  metadata?: Record<string, unknown>
  variants?: Array<{
    calculated_price?: { calculated_amount?: number | string | null; currency_code?: string | null } | null
  }>
}

type Fetch = (url: string, init?: { headers?: Record<string, string> }) => Promise<{
  ok: boolean
  status: number
  json: () => Promise<any>
}>

export const PAGE_SIZE = 100
const FIELDS = "title,handle,+metadata,*variants.calculated_price"

export function isPublicBook(product: ApiBook): boolean {
  if (product.metadata?.catalog_sync_status !== "ready") return false
  return (product.variants ?? []).some((variant) => {
    const price = variant.calculated_price
    const amount = Number(price?.calculated_amount)
    return Number.isFinite(amount) && amount > 0 && price?.currency_code?.toLowerCase() === "cop"
  })
}

export async function fetchPublishedBooks(options: {
  fetchFn: Fetch
  backendUrl: string
  publishableKey: string
}): Promise<ApiBook[]> {
  const { fetchFn, backendUrl, publishableKey } = options
  const headers = publishableKey ? { "x-publishable-api-key": publishableKey } : undefined
  const get = async (path: string) => {
    const response = await fetchFn(`${backendUrl}${path}`, { headers })
    if (!response.ok) throw new Error(`Medusa store API answered ${response.status} for ${path}`)
    return response.json()
  }

  const { regions } = (await get("/store/regions")) as {
    regions: Array<{ id: string; currency_code: string }>
  }
  const region = regions.find((candidate) => candidate.currency_code?.toLowerCase() === "cop")
  if (!region) throw new Error("No COP (Colombia) region found in the store")

  const all: ApiBook[] = []
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { products, count } = (await get(
      `/store/products?limit=${PAGE_SIZE}&offset=${offset}&region_id=${region.id}&fields=${encodeURIComponent(FIELDS)}`
    )) as { products: ApiBook[]; count?: number }
    all.push(...products)
    const done = products.length < PAGE_SIZE || (typeof count === "number" && offset + PAGE_SIZE >= count)
    if (done) break
  }
  return all.filter(isPublicBook)
}
