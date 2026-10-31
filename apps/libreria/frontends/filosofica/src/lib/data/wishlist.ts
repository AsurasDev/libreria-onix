"use server"
import { sdk } from "@lib/config"
import { getAuthHeaders } from "./cookies"
import { cookies } from "next/headers"
import { revalidatePath } from "next/cache"
import { signInWithGoogle } from "./customer"
import { safeReturnTo, WISHLIST_PENDING_COOKIE, type WishlistType } from "@lib/wishlist-config"

export type ImportStage = "evaluacion" | "camino" | "local"
export type BookOrigin = "local" | "import"
export type WishlistIds = { saved: string[]; interest: Array<{ product_id: string; notify: boolean }> }
/** One row of GET /store/wishlist, as the backend sends it. */
export type WishlistEntry = {
  id: string; product_id: string; type: WishlistType; notify: boolean; notified_at: string | null; created_at: string
  product: { id: string; title: string; handle: string; thumbnail: string | null; metadata: { author: string | null } } | null
  origin: BookOrigin | null; stage: ImportStage | null; interest: boolean; count: number
}
export type WishlistPage = { items: WishlistEntry[]; count: number; offset: number; limit: number }
export type WishlistActionResult =
  | { ok: true; interestCount: number | null }
  | { ok: false; loginRequired?: true; error?: string }

const status = (error: unknown) => (error as { status?: number }).status

const revalidateAccount = () => {
  revalidatePath("/account/saved")
  revalidatePath("/account/import-interest")
}

/** Saved and interest ids for the signed-in reader, or null without a session. */
export async function getWishlistIds(): Promise<WishlistIds | null> {
  const headers = await getAuthHeaders()
  if (!headers.authorization) return null
  try {
    return await sdk.client.fetch<WishlistIds>("/store/wishlist/ids", { headers, cache: "no-store" })
  } catch (error) {
    if (status(error) !== 401) console.warn("[wishlist] ids unavailable")
    return null
  }
}

export async function getWishlist(type: WishlistType, offset = 0): Promise<WishlistPage | null> {
  const headers = await getAuthHeaders()
  if (!headers.authorization) return null
  try {
    return await sdk.client.fetch<WishlistPage>("/store/wishlist", { headers, cache: "no-store", query: { type, offset } })
  } catch (error) {
    if (status(error) === 401) return null
    throw error
  }
}

export async function addToWishlist(productId: string, type: WishlistType, notify?: boolean): Promise<WishlistActionResult> {
  const headers = await getAuthHeaders()
  if (!headers.authorization) return { ok: false, loginRequired: true }
  try {
    const result = await sdk.client.fetch<{ interest_count: number | null }>("/store/wishlist", {
      method: "POST", headers, body: { product_id: productId, type, ...(notify === undefined ? {} : { notify }) },
    })
    revalidateAccount()
    return { ok: true, interestCount: result.interest_count ?? null }
  } catch (error) {
    if (status(error) === 401) return { ok: false, loginRequired: true }
    return { ok: false, error: type === "interest"
      ? "No pudimos sumar tu interés. Inténtalo de nuevo."
      : "No pudimos guardar el libro. Inténtalo de nuevo." }
  }
}

export async function removeFromWishlist(productId: string, type: WishlistType): Promise<WishlistActionResult> {
  const headers = await getAuthHeaders()
  if (!headers.authorization) return { ok: false, loginRequired: true }
  try {
    await sdk.client.fetch(`/store/wishlist/${encodeURIComponent(productId)}`, { method: "DELETE", headers, query: { type } })
    revalidateAccount()
    return { ok: true, interestCount: null }
  } catch (error) {
    if (status(error) === 401) return { ok: false, loginRequired: true }
    return { ok: false, error: "No pudimos quitar el libro. Inténtalo de nuevo." }
  }
}

export async function setInterestNotify(productId: string, notify: boolean): Promise<WishlistActionResult> {
  const headers = await getAuthHeaders()
  if (!headers.authorization) return { ok: false, loginRequired: true }
  try {
    await sdk.client.fetch(`/store/wishlist/${encodeURIComponent(productId)}`, { method: "PATCH", headers, body: { notify, type: "interest" } })
    revalidatePath("/account/import-interest")
    return { ok: true, interestCount: null }
  } catch (error) {
    if (status(error) === 401) return { ok: false, loginRequired: true }
    return { ok: false, error: "No pudimos cambiar el aviso. Inténtalo de nuevo." }
  }
}

/** Public counts, never cached here: an optimistic +1 must not be undone by a stale number. */
export async function getInterestCounts(productIds: string[]): Promise<Record<string, number>> {
  const ids = Array.from(new Set(productIds.filter(id => typeof id === "string" && id.length > 0 && id.length <= 255))).slice(0, 100)
  if (!ids.length) return {}
  try {
    const { counts } = await sdk.client.fetch<{ counts: Record<string, number> }>("/store/interest-counts", {
      cache: "no-store", query: { product_id: ids },
    })
    return counts
  } catch {
    return {}
  }
}

/** Remembers the action for 30 minutes and replays it in completeGoogleSignIn. */
export async function startWishlistLogin(input: { productId: string; type: WishlistType; notify?: boolean; returnTo?: string }) {
  const store = await cookies()
  if (typeof input.productId === "string" && input.productId && input.productId.length <= 255 && (input.type === "saved" || input.type === "interest")) {
    store.set(WISHLIST_PENDING_COOKIE, JSON.stringify({
      productId: input.productId, type: input.type, notify: input.notify !== false, returnTo: safeReturnTo(input.returnTo),
    }), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 1800 })
  } else store.delete(WISHLIST_PENDING_COOKIE)
  await signInWithGoogle(false, true)
}
