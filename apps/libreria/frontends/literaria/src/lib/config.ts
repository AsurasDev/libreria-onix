import { getLocaleHeader } from "@lib/util/get-locale-header"
import { storeName, storeSalesChannelId } from "@lib/store-brand"
import Medusa, { FetchArgs, FetchInput } from "@medusajs/js-sdk"
import { unstable_cache } from "next/cache"

// Defaults to standard port for Medusa server
let MEDUSA_BACKEND_URL = "http://localhost:9000"

if (process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL) {
  MEDUSA_BACKEND_URL = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL
}

export const sdk = new Medusa({
  baseUrl: MEDUSA_BACKEND_URL,
  debug: process.env.NODE_ENV === "development",
  publishableKey: process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY,
})

const originalFetch = sdk.client.fetch.bind(sdk.client)

// Keep responses scoped to this SDK. Only the slot count and FIFO are shared
// between route bundles in the same Next.js process.
type CatalogQueue = { available: number; waiting: Array<() => void> }
const shared = globalThis as typeof globalThis & { __storefrontCatalogQueue?: CatalogQueue }
const queue: CatalogQueue = shared.__storefrontCatalogQueue ??= { available: 3, waiting: [] }
const pendingCatalog = new Map<string, Promise<unknown>>()
const publicFilters = new Set([
  "limit", "offset", "region_id", "order", "fields", "id", "handle", "q",
  "category_id", "collection_id", "tag_id", "is_giftcard", "product_id",
])

function isPublicCatalogRead(input: FetchInput, init: FetchArgs) {
  return typeof window === "undefined" &&
    (input === "/store/products" || input === "/store/book-origins") &&
    init.method === "GET" && init.cache === "force-cache" &&
    init.next?.tags?.length === 1 && init.next.tags[0] === "public-catalog" &&
    typeof init.next.revalidate === "number" && init.next.revalidate > 0 &&
    Object.keys(init).every(key => ["method", "query", "headers", "cache", "next"].includes(key)) &&
    Object.keys(init.headers ?? {}).every(key => key === "x-medusa-locale") &&
    Object.keys(init.query ?? {}).every(key => publicFilters.has(key))
}

async function fetchCatalog<T>(input: FetchInput, request: FetchArgs) {
  if (queue.available > 0) queue.available--
  else await new Promise<void>(resolve => queue.waiting.push(resolve))

  try {
    // Only unstable_cache may revalidate. A second fetch cache here would
    // refresh stale pages in the background after releasing the slot.
    return await originalFetch<T>(input, {
      ...request, cache: "no-store", signal: AbortSignal.timeout(30_000),
    })
  } finally {
    const resume = queue.waiting.shift()
    if (resume) resume()
    else queue.available++
  }
}

sdk.client.fetch = async <T>(
  input: FetchInput,
  init?: FetchArgs
): Promise<T> => {
  const headers = { ...init?.headers }
  let localeHeader: Record<string, string | null> | undefined
  try {
    localeHeader = await getLocaleHeader()
    headers["x-medusa-locale"] ??= localeHeader["x-medusa-locale"]
  } catch {}

  const newHeaders = {
    ...localeHeader,
    ...headers,
  }
  init = {
    ...init,
    headers: newHeaders,
  }
  if (!isPublicCatalogRead(input, init)) return originalFetch<T>(input, init)

  const backend = new URL(MEDUSA_BACKEND_URL)
  const key = JSON.stringify([storeName, storeSalesChannelId, backend.origin, backend.pathname, input, init])
  const { next, ...request } = init
  // Resolve cookies and the effective locale above, outside the cached scope.
  // Both cold misses and background refreshes run through this same callback.
  return unstable_cache(() => {
    const pending = pendingCatalog.get(key)
    if (pending) return pending as Promise<T>

    const result = fetchCatalog<T>(input, request).finally(() => pendingCatalog.delete(key))
    pendingCatalog.set(key, result)
    return result
  }, [key], next)()
}
