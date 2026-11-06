"use server"

import { storefrontError } from "@lib/util/storefront-error"

import { sdk } from "@lib/config"
import { isSeparateBookstore } from "@lib/store-brand"
import { parseWishlistPending, WISHLIST_PENDING_COOKIE, withWishlistResult, type WishlistResult } from "@lib/wishlist-config"
import medusaError from "@lib/util/medusa-error"
import { loginErrorPath } from "./login-errors"
import { HttpTypes } from "@medusajs/types"
import { revalidateTag } from "next/cache"
import { redirect } from "next/navigation"
import { cookies } from "next/headers"
import {
  getAuthHeaders,
  getCacheTag,
  getCartId,
  removeAuthToken,
  removeCartId,
  setAuthToken,
  setCartId,
} from "./cookies"

export const retrieveCustomer =
  async (): Promise<(HttpTypes.StoreCustomer & { has_account?: boolean }) | null> => {
    const authHeaders = await getAuthHeaders()

    if (!authHeaders.authorization) return null

    const headers = {
      ...authHeaders,
    }

    // Never cached: the backend must validate the token on every private read. A
    // cached /me (keyed by the same bearer) kept showing the profile after the JWT
    // expired and Medusa already answered 401.
    return await sdk.client
      .fetch<{ customer: HttpTypes.StoreCustomer & { has_account?: boolean } }>(`/store/customers/me`, {
        method: "GET",
        query: {
          fields: "*orders,+has_account",
        },
        headers,
        cache: "no-store",
      })
      .then(({ customer }) => customer)
      .catch(() => null)
  }

export async function signInWithGoogle(checkout = false, wishlist = false) {
  const cartId = await getCartId()
  if (cartId) await setCartId(cartId)
  const cookieStore = await cookies()
  cookieStore.set("_login_destination", wishlist === true ? "wishlist" : checkout === true ? "checkout" : "account", {
    httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "lax", path: "/", maxAge: 60 * 30,
  })
  const result = isSeparateBookstore
    ? await sdk.client.fetch<{ location: string }>("/store/bookstore-auth", { method: "POST" })
    : await sdk.auth.login("customer", "google", {})

  if (typeof result !== "object" || !("location" in result)) {
    throw new Error("No se pudo iniciar sesión con Google. Inténtalo de nuevo.")
  }

  redirect(result.location)
}

function isNextRedirect(e: unknown): boolean {
  return (
    typeof e === "object" &&
    e !== null &&
    "digest" in e &&
    typeof (e as { digest?: unknown }).digest === "string" &&
    ((e as { digest: string }).digest.startsWith("NEXT_REDIRECT") ||
      (e as { digest: string }).digest.startsWith("NEXT_NOT_FOUND"))
  )
}

export async function completeGoogleSignIn(
  code: string,
  state: string,
  _countryCode: string
) {
  // A failed checkout sign-in returns to the login with next=checkout, so the retry resumes the purchase.
  const loginDestination = (await cookies()).get("_login_destination")?.value
  let jwt: string
  try {
    const tokenResp = await sdk.auth.callback("customer", "google", { code, state })
    if (typeof tokenResp !== "string") {
      console.error("[google] unexpected MFA challenge response")
      redirect(loginErrorPath("mfa_required", loginDestination))
    }
    jwt = tokenResp
  } catch (e) {
    if (isNextRedirect(e)) throw e
    console.error("[google] auth callback failed:", e)
    redirect(loginErrorPath("callback_failed", loginDestination))
  }

  let finalToken: string = jwt

  type JwtPayload = {
    actor_id?: string
    auth_identity_id?: string
    app_metadata?: { email?: string; first_name?: string; last_name?: string }
    user_metadata?: { email?: string; given_name?: string; family_name?: string }
    email?: string
  }
  const payload = JSON.parse(
    Buffer.from(jwt.split(".")[1], "base64").toString("utf-8")
  ) as JwtPayload

  if (!payload.actor_id) {
    const email = payload.user_metadata?.email || payload.app_metadata?.email || payload.email
    const createBody: Record<string, string> = {}
    if (email) createBody.email = email
    const firstName = payload.user_metadata?.given_name || payload.app_metadata?.first_name
    const lastName = payload.user_metadata?.family_name || payload.app_metadata?.last_name
    if (firstName) createBody.first_name = firstName
    if (lastName) createBody.last_name = lastName

    try {
      await sdk.client.fetch("/store/customers", {
        method: "POST",
        body: createBody,
        headers: { authorization: `Bearer ${jwt}` },
      })
      const refreshed = await sdk.client.fetch<{ token: string }>(
        "/auth/token/refresh",
        {
          method: "POST",
          headers: { authorization: `Bearer ${jwt}` },
        }
      )
      finalToken = refreshed.token
    } catch (e) {
      if (isNextRedirect(e)) throw e
      const err = e as { message?: string; status?: number; body?: unknown }
      console.error(
        "[google] customer create/refresh failed:",
        JSON.stringify({
          message: storefrontError(err),
          status: err.status,
          body: err.body,
        })
      )
      redirect(loginErrorPath("customer_create_failed", loginDestination))
    }
  }

  await setAuthToken(finalToken)
  const customerCacheTag = await getCacheTag("customers")
  revalidateTag(customerCacheTag)
  await transferCart()
  const cookieStore = await cookies()
  const destination = cookieStore.get("_login_destination")?.value
  const checkout = destination === "checkout"
  if (destination === "wishlist") {
    // Replay the save or interest chosen before signing in, then return to that page.
    const pending = parseWishlistPending(cookieStore.get(WISHLIST_PENDING_COOKIE)?.value)
    let result: WishlistResult = "error"
    if (pending) {
      try {
        await sdk.client.fetch("/store/wishlist", {
          method: "POST", headers: { authorization: `Bearer ${finalToken}` },
          body: { product_id: pending.productId, type: pending.type, notify: pending.notify },
        })
        result = pending.type
      } catch (e) {
        console.warn("[wishlist] pending action failed:", (e as { status?: number }).status ?? storefrontError(e))
      }
    }
    cookieStore.delete(WISHLIST_PENDING_COOKIE)
    cookieStore.delete("_login_destination")
    redirect(pending ? withWishlistResult(pending.returnTo, result, pending.productId) : "/account/saved")
  }
  cookieStore.delete("_login_destination")
  redirect(checkout ? "/checkout?step=address" : "/account")
}

export const updateCustomer = async (body: HttpTypes.StoreUpdateCustomer) => {
  const headers = {
    ...(await getAuthHeaders()),
  }

  const updateRes = await sdk.store.customer
    .update(body, {}, headers)
    .then(({ customer }) => customer)
    .catch(medusaError)

  const cacheTag = await getCacheTag("customers")
  revalidateTag(cacheTag)

  return updateRes
}

export async function signout(_countryCode: string) {
  await sdk.auth.logout()

  await removeAuthToken()

  const customerCacheTag = await getCacheTag("customers")
  revalidateTag(customerCacheTag)

  await removeCartId()

  const cartCacheTag = await getCacheTag("carts")
  revalidateTag(cartCacheTag)

  redirect(`/account`)
}

export async function transferCart() {
  const cartId = await getCartId()
  const headers = await getAuthHeaders()
  if (!headers.authorization) return
  const { customer } = await sdk.client.fetch<{ customer: HttpTypes.StoreCustomer }>(
    "/store/customers/me", { headers, cache: "no-store", query: { fields: "id" } }
  )
  type ActiveCart = Pick<HttpTypes.StoreCart, "id" | "customer_id" | "completed_at" | "items">
  let cart: ActiveCart | null = null
  if (cartId) {
    try {
      const response = await sdk.client.fetch<{ cart: ActiveCart }>(`/store/carts/${cartId}`, {
        headers, cache: "no-store", query: { fields: "id,customer_id,completed_at,*items" },
      })
      cart = response.cart
    } catch (error) {
      if ((error as { status?: number }).status !== 404) throw error
    }
  }
  if (cart && !cart.completed_at && cart.customer_id === customer.id) return
  if (cart && !cart.completed_at && !cart.customer_id && cart.items?.length) {
    await sdk.store.cart.transferCart(cart.id, {}, headers)
    await setCartId(cart.id)
  } else {
    const saved = await sdk.client.fetch<{ cart_id: string | null }>("/store/customers/me/active-cart", {
      headers, cache: "no-store",
    })
    if (saved.cart_id) await setCartId(saved.cart_id)
    else if (cart && !cart.completed_at && !cart.customer_id) {
      await sdk.store.cart.transferCart(cart.id, {}, headers)
    } else if (cartId) await removeCartId()
  }

  const cartCacheTag = await getCacheTag("carts")
  revalidateTag(cartCacheTag)
}

/** Save checkout details before payment, without adding the same address twice. */
export async function saveCheckoutAddress(address: HttpTypes.StoreCreateCustomerAddress) {
  const headers = await getAuthHeaders()
  if (!headers.authorization) return
  const { addresses } = await sdk.client.fetch<{ addresses: HttpTypes.StoreCustomerAddress[] }>(
    "/store/customers/me/addresses", { headers, cache: "no-store", query: { limit: 100 } }
  )
  const fields = ["first_name", "last_name", "address_1", "address_2", "company", "city", "province", "postal_code", "country_code", "phone"] as const
  const normalized = (value: unknown) => String(value ?? "").trim().toLocaleLowerCase("es")
  if (!addresses.some(saved => fields.every(key => normalized(saved[key]) === normalized(address[key])))) {
    await sdk.store.customer.createAddress(address, {}, headers)
    revalidateTag(await getCacheTag("customers"))
  }
}

/**
 * Optional text fields of the address form. A field present in the form is always
 * sent, so clearing it (e.g. deleting the phone) persists as null; a field the form
 * does not render is left out and keeps its stored value. Medusa's store address
 * payload accepts `address_name` and `phone` as nullable strings.
 */
function optionalAddressField(formData: FormData, name: "address_name" | "phone") {
  if (!formData.has(name)) return {}
  const value = String(formData.get(name) ?? "").trim()
  return { [name]: value || null }
}

export const addCustomerAddress = async (
  currentState: Record<string, unknown>,
  formData: FormData
): Promise<{ success: boolean; error: string | null }> => {
  const isDefaultBilling = (currentState.isDefaultBilling as boolean) || false
  const isDefaultShipping = (currentState.isDefaultShipping as boolean) || false

  const address = {
    first_name: formData.get("first_name") as string,
    last_name: formData.get("last_name") as string,
    company: formData.get("company") as string,
    address_1: formData.get("address_1") as string,
    address_2: formData.get("address_2") as string,
    city: formData.get("city") as string,
    postal_code: formData.get("postal_code") as string,
    province: formData.get("province") as string,
    country_code: formData.get("country_code") as string,
    ...optionalAddressField(formData, "address_name"),
    ...optionalAddressField(formData, "phone"),
    is_default_billing: isDefaultBilling,
    is_default_shipping: isDefaultShipping,
  } as HttpTypes.StoreCreateCustomerAddress

  const headers = {
    ...(await getAuthHeaders()),
  }

  return sdk.store.customer
    .createAddress(address, {}, headers)
    .then(async () => {
      const customerCacheTag = await getCacheTag("customers")
      revalidateTag(customerCacheTag)
      return { success: true, error: null }
    })
    .catch((err) => {
      return { success: false, error: storefrontError(err) }
    })
}

export const deleteCustomerAddress = async (
  addressId: string
): Promise<void> => {
  const headers = {
    ...(await getAuthHeaders()),
  }

  await sdk.store.customer
    .deleteAddress(addressId, headers)
    .then(async () => {
      const customerCacheTag = await getCacheTag("customers")
      revalidateTag(customerCacheTag)
      return { success: true, error: null }
    })
    .catch((err) => {
      return { success: false, error: storefrontError(err) }
    })
}

export const listCustomerAddresses = async (): Promise<
  HttpTypes.StoreCustomerAddress[]
> => {
  const headers = {
    ...(await getAuthHeaders()),
  }

  if (!headers.authorization) return []

  // Same rule as retrieveCustomer: private data is only served after a fresh check.
  return sdk.client
    .fetch<{ addresses: HttpTypes.StoreCustomerAddress[] }>(
      `/store/customers/me/addresses`,
      {
        method: "GET",
        query: { fields: "+address_name" },
        headers,
        cache: "no-store",
      }
    )
    .then(({ addresses }) => addresses)
    .catch(() => [])
}

export const updateCustomerAddress = async (
  currentState: Record<string, unknown>,
  formData: FormData
): Promise<{ success: boolean; error: string | null }> => {
  const addressId =
    (currentState.addressId as string) || (formData.get("addressId") as string)

  if (!addressId) {
    return { success: false, error: "Selecciona una dirección." }
  }

  const address = {
    first_name: formData.get("first_name") as string,
    last_name: formData.get("last_name") as string,
    company: formData.get("company") as string,
    address_1: formData.get("address_1") as string,
    address_2: formData.get("address_2") as string,
    city: formData.get("city") as string,
    postal_code: formData.get("postal_code") as string,
    province: formData.get("province") as string,
    country_code: formData.get("country_code") as string,
    ...optionalAddressField(formData, "address_name"),
    ...optionalAddressField(formData, "phone"),
  } as HttpTypes.StoreUpdateCustomerAddress

  const headers = {
    ...(await getAuthHeaders()),
  }

  return sdk.store.customer
    .updateAddress(addressId, address, {}, headers)
    .then(async () => {
      const customerCacheTag = await getCacheTag("customers")
      revalidateTag(customerCacheTag)
      return { success: true, error: null }
    })
    .catch((err) => {
      return { success: false, error: storefrontError(err) }
    })
}
