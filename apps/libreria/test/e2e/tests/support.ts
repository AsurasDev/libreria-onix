import { test, expect, type Page } from "@playwright/test"
import { fetchPublishedBooks, type ApiBook } from "../lib/published-books"

/**
 * Public URLs have NO country prefix: Colombia is the only commerce region and
 * the middleware rewrites it internally. Legacy /co/... URLs redirect (308).
 *
 * Catalog expectations come from the real Medusa store API, never from static
 * or invented data, so an empty or fictional catalog fails instead of passing.
 */
const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:9000"
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || ""

export type { ApiBook } from "../lib/published-books"

/**
 * Published books as the storefront gates them: catalog_sync_status "ready" AND a
 * positive calculated COP price, read for the Colombian region over the whole
 * (paginated) catalog. See ../lib/published-books.ts.
 */
export async function publishedBooks(): Promise<ApiBook[]> {
  return fetchPublishedBooks({
    fetchFn: (url, init) => fetch(url, init),
    backendUrl: BACKEND_URL,
    publishableKey: PUBLISHABLE_KEY,
  })
}

/** Skips (and labels the skip) when the suite has no real backend to compare against. */
export function requireBackend() {
  test.skip(
    !PUBLISHABLE_KEY,
    "NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY not set: real-catalog assertions were not executed"
  )
}

export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  )
  expect(overflow, "page scrolls horizontally").toBeLessThanOrEqual(0)
}
