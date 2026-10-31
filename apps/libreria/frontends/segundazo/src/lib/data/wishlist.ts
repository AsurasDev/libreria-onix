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
  | { ok: true }
  | { ok: false; loginRequired?: true; error?: string }

const status = (error: unknown) => (error as { status?: number }).status

/** Saved ids for the signed-in reader, or null without a session. */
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

/** Segundazo only keeps «Guardados». */
export async function getSaved(offset = 0): Promise<WishlistPage | null> {
  const headers = await getAuthHeaders()
  if (!headers.authorization) return null
  try {
    return await sdk.client.fetch<WishlistPage>("/store/wishlist", { headers, cache: "no-store", query: { type: "saved", offset } })
  } catch (error) {
    if (status(error) === 401) return null
    throw error
  }
}

export async function saveBook(productId: string): Promise<WishlistActionResult> {
  const headers = await getAuthHeaders()
  if (!headers.authorization) return { ok: false, loginRequired: true }
  try {
    await sdk.client.fetch("/store/wishlist", { method: "POST", headers, body: { product_id: productId, type: "saved" } })
    revalidatePath("/account/saved")
    return { ok: true }
  } catch (error) {
    if (status(error) === 401) return { ok: false, loginRequired: true }
    return { ok: false, error: "No pudimos guardar el libro. Inténtalo de nuevo." }
  }
}

export async function unsaveBook(productId: string): Promise<WishlistActionResult> {
  const headers = await getAuthHeaders()
  if (!headers.authorization) return { ok: false, loginRequired: true }
  try {
    await sdk.client.fetch(`/store/wishlist/${encodeURIComponent(productId)}`, { method: "DELETE", headers, query: { type: "saved" } })
    revalidatePath("/account/saved")
    return { ok: true }
  } catch (error) {
    if (status(error) === 401) return { ok: false, loginRequired: true }
    return { ok: false, error: "No pudimos quitar el libro. Inténtalo de nuevo." }
  }
}

/** Remembers the save for 30 minutes and replays it in completeGoogleSignIn. */
export async function startWishlistLogin(input: { productId: string; returnTo?: string }) {
  const store = await cookies()
  if (typeof input.productId === "string" && input.productId && input.productId.length <= 255) {
    store.set(WISHLIST_PENDING_COOKIE, JSON.stringify({
      productId: input.productId, type: "saved", notify: true, returnTo: safeReturnTo(input.returnTo),
    }), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 1800 })
  } else store.delete(WISHLIST_PENDING_COOKIE)
  await signInWithGoogle(false, true)
}
