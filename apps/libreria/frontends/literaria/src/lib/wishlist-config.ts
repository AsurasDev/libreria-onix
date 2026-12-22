import { isSegundazo } from "./store-brand"

export type WishlistType = "saved" | "interest"
export type WishlistModel = "C" | "A"
export type InterestCountDisplay = "always" | "hover" | "never"

/**
 * Model C (default): "Me interesa" is offered by the question shown after saving an
 * imported book, and managed from the account. Model A also shows the button on the
 * product page and on every imported book card.
 */
export const WISHLIST_MODEL: WishlistModel = process.env.NEXT_PUBLIC_WISHLIST_MODEL === "A" ? "A" : "C"
/** Segundazo sells used copies: there is nothing to import, so no interest list. */
export const INTEREST_ENABLED = !isSegundazo
const display = process.env.NEXT_PUBLIC_INTEREST_COUNT_DISPLAY
export const INTEREST_COUNT_DISPLAY: InterestCountDisplay = display === "hover" || display === "never" ? display : "always"

export const WISHLIST_PENDING_COOKIE = "_wishlist_pending"
export type WishlistResult = WishlistType | "error"

/**
 * Only same-origin paths survive the Google round trip: "//host" and "/\host"
 * are protocol-relative for browsers, so they would open a redirect.
 */
export function safeReturnTo(value: unknown, fallback = "/account/saved"): string {
  if (typeof value !== "string" || value.length > 2000 || !/^\/(?!\/)/.test(value)) return fallback
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return fallback
  return value
}

/** Appends the outcome the storefront reads back (wl, wl_pid) and drops any stale one. */
export function withWishlistResult(returnTo: string, result: WishlistResult, productId?: string): string {
  const url = new URL(safeReturnTo(returnTo), "http://storefront.local")
  url.searchParams.delete("wl")
  url.searchParams.delete("wl_pid")
  url.searchParams.set("wl", result)
  if (productId) url.searchParams.set("wl_pid", productId)
  return `${url.pathname}${url.search}${url.hash}`
}

export type WishlistPending = { productId: string; type: WishlistType; notify: boolean; returnTo: string }

/** The pending action is read back from an httpOnly cookie; anything malformed is ignored. */
export function parseWishlistPending(raw: string | undefined): WishlistPending | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<WishlistPending>
    if (typeof value.productId !== "string" || !value.productId || value.productId.length > 255) return null
    if (value.type !== "saved" && value.type !== "interest") return null
    return { productId: value.productId, type: value.type, notify: value.notify !== false, returnTo: safeReturnTo(value.returnTo) }
  } catch {
    return null
  }
}
