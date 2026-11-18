import type { FetchArgs, FetchInput } from '@medusajs/js-sdk'

export function fetchCatalogBatch<T>(
  client: { fetch<R>(input: FetchInput, init?: FetchArgs): Promise<R> },
  options: {
    regionId: string
    offset: number
    query: Record<string, unknown>
    fields: string
    headers: Record<string, string>
  }
): Promise<T>
