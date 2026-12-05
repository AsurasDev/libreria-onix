import "server-only"
import { getWishlist } from "@lib/data/wishlist"
import { listBooksByIds } from "@modules/literaria/lib/data"
import { toSavedBooks, type SavedBook } from "./saved"

/**
 * The reader's saved books for «Guardados», newest first: the first page of
 * GET /store/wishlist (100 rows, already by `created_at` desc) joined with the
 * catalog. Null without a session; an unavailable wishlist leaves an empty
 * list, so the home still renders.
 */
export async function loadSavedBooks(countryCode: string): Promise<SavedBook[] | null> {
  let page
  try {
    page = await getWishlist("saved")
  } catch {
    console.warn("[filosofica] saved books unavailable")
    return []
  }
  if (!page) return null
  const books = await listBooksByIds(page.items.map(item => item.product_id), countryCode)
  return toSavedBooks(page.items, books)
}
