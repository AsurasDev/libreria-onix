"use server"

import { sdk } from "@lib/config"
import { fetchCatalogBatch } from "./catalog-client.mjs"
import { sortProducts } from "@lib/util/sort-products"
import { HttpTypes } from "@medusajs/types"
import { SortOptions } from "@modules/store/components/refinement-list/sort-products"
import { isPublicCatalogProduct } from "@modules/literaria/lib/book-adapter"
import { getAuthHeaders } from "./cookies"
import { getRegion, retrieveRegion } from "./regions"

export const listProducts = async ({
  anonymous = false,
  pageParam = 1,
  fetchAll = false,
  queryParams,
  countryCode,
  regionId,
}: {
  anonymous?: boolean
  fetchAll?: boolean
  pageParam?: number
  queryParams?: HttpTypes.FindParams & HttpTypes.StoreProductListParams
  countryCode?: string
  regionId?: string
}): Promise<{
  response: { products: HttpTypes.StoreProduct[]; count: number }
  nextPage: number | null
  queryParams?: HttpTypes.FindParams & HttpTypes.StoreProductListParams
}> => {
  if (!countryCode && !regionId) {
    throw new Error("Selecciona un país para consultar el catálogo.")
  }

  const limit = queryParams?.limit || 12
  const _pageParam = Math.max(pageParam, 1)
  const offset = _pageParam === 1 ? 0 : (_pageParam - 1) * limit

  let region: HttpTypes.StoreRegion | undefined | null

  if (countryCode) {
    region = await getRegion(countryCode)
  } else {
    region = await retrieveRegion(regionId!)
  }

  if (!region) {
    return {
      response: { products: [], count: 0 },
      nextPage: null,
    }
  }

  const headers = {
    ...(anonymous ? {} : await getAuthHeaders()),
  }
  const {
    fields: requestedFields,
    limit: _requestedLimit,
    offset: _requestedOffset,
    ...restQueryParams
  } = queryParams ?? {}
  const fields = [
    requestedFields,
    "+metadata",
    "*variants.calculated_price",
    "+variants.inventory_quantity",
    "*variants.images",
    "+tags",
  ].filter(Boolean).join(",")

  // Medusa doesn't expose a Store API predicate for calculated prices plus
  // catalog metadata. Scan the matching result set first so drafts cannot
  // create partially filled pages or leak through later pages.
  const batchSize = 100
  const publicProducts: HttpTypes.StoreProduct[] = []
  const fetchBatch = (upstreamOffset: number) => fetchCatalogBatch<{
    products: HttpTypes.StoreProduct[]
    count: number
  }>(sdk.client, {
    regionId: region.id,
    offset: upstreamOffset,
    query: restQueryParams,
    fields,
    headers,
  })

  const first = await fetchBatch(0)
  publicProducts.push(...first.products.filter(isPublicCatalogProduct))
  // Bound concurrency so cold loads do not wait for every page sequentially
  // and large catalogs cannot create an unbounded burst of backend requests.
  const concurrency = 3
  if (first.products.length) {
    for (let start = batchSize; start < first.count; start += batchSize * concurrency) {
      const offsets = Array.from({ length: concurrency }, (_, i) => start + i * batchSize)
        .filter(offset => offset < first.count)
      const batches = await Promise.all(offsets.map(fetchBatch))
      for (const batch of batches) {
        publicProducts.push(...batch.products.filter(isPublicCatalogProduct))
      }
    }
  }

  const requestedOrder = restQueryParams.order ?? "created_at"
  if (requestedOrder === "created_at" || requestedOrder === "-created_at") {
    // Medusa can create several products in the same millisecond. Reproduce
    // the requested creation-time order and make those ties deterministic
    // across processes and freshly seeded databases.
    const direction = requestedOrder === "created_at" ? 1 : -1
    publicProducts.sort((a, b) => {
      const aCreatedAt = new Date(a.created_at ?? 0).getTime()
      const bCreatedAt = new Date(b.created_at ?? 0).getTime()
      if (aCreatedAt !== bCreatedAt) return direction * (aCreatedAt - bCreatedAt)
      return (a.handle ?? "").localeCompare(b.handle ?? "")
    })
  }

  const products = fetchAll ? publicProducts : publicProducts.slice(offset, offset + limit)
  const count = publicProducts.length
  const nextPage = !fetchAll && count > offset + limit ? _pageParam + 1 : null

  return {
    response: { products, count },
    nextPage,
    queryParams,
  }
}

/** One book's origin as GET /store/book-origins reports it. */
export type ReportedBookOrigin = { origin?: unknown; stage?: unknown; interest?: unknown }

/**
 * The backend's origin, import stage and interest rule for each book (100 ids
 * per call, 3 calls at a time). A failed batch leaves its books unreported, so
 * the storefront offers no interest the backend would refuse.
 */
export const listBookOrigins = async (productIds: string[]): Promise<Record<string, ReportedBookOrigin>> => {
  const ids = Array.from(new Set(productIds.filter(Boolean)))
  const origins: Record<string, ReportedBookOrigin> = {}
  const batches: string[][] = []
  for (let i = 0; i < ids.length; i += 100) batches.push(ids.slice(i, i + 100))
  for (let i = 0; i < batches.length; i += 3) {
    await Promise.all(batches.slice(i, i + 3).map(batch =>
      sdk.client.fetch<{ origins: Record<string, ReportedBookOrigin> }>("/store/book-origins", {
        method: "GET",
        query: { product_id: batch },
        // Public and per store (publishable key): shared like the catalog itself.
        cache: "force-cache",
        next: { revalidate: 30, tags: ["public-catalog"] },
      }).then(
        result => { Object.assign(origins, result.origins) },
        () => { console.warn("[catalog] book origins unavailable") },
      )))
  }
  return origins
}

/**
 * This will fetch 100 products to the Next.js cache and sort them based on the sortBy parameter.
 * It will then return the paginated products based on the page and limit parameters.
 */
export const listProductsWithSort = async ({
  page = 0,
  queryParams,
  sortBy = "created_at",
  countryCode,
}: {
  page?: number
  queryParams?: HttpTypes.FindParams & HttpTypes.StoreProductParams
  sortBy?: SortOptions
  countryCode: string
}): Promise<{
  response: { products: HttpTypes.StoreProduct[]; count: number }
  nextPage: number | null
  queryParams?: HttpTypes.FindParams & HttpTypes.StoreProductParams
}> => {
  const limit = queryParams?.limit || 12

  const {
    response: { products, count },
  } = await listProducts({
    pageParam: 0,
    queryParams: {
      ...queryParams,
      limit: 100,
    },
    countryCode,
  })

  const sortedProducts = sortProducts(products, sortBy)

  const pageParam = (page - 1) * limit

  const nextPage = count > pageParam + limit ? pageParam + limit : null

  const paginatedProducts = sortedProducts.slice(pageParam, pageParam + limit)

  return {
    response: {
      products: paginatedProducts,
      count,
    },
    nextPage,
    queryParams,
  }
}
