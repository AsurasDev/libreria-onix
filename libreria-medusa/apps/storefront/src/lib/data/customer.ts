"use server"

import { storefrontError } from "@lib/util/storefront-error"

import { sdk } from "@lib/config"
import medusaError from "@lib/util/medusa-error"
import { HttpTypes } from "@medusajs/types"
import { revalidateTag } from "next/cache"
import { redirect } from "next/navigation"
import { cookies } from "next/headers"
import {
  getAuthHeaders,
  getCacheOptions,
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

    const next = {
      ...(await getCacheOptions("customers")),
    }

    return await sdk.client
      .fetch<{ customer: HttpTypes.StoreCustomer & { has_account?: boolean } }>(`/store/customers/me`, {
        method: "GET",
        query: {
          fields: "*orders,+has_account",
        },
        headers,
        next,
        cache: "force-cache",
      })
      .then(({ customer }) => customer)
      .catch(() => null)
  }

export async function signInWithGoogle(checkout = false) {
  const cartId = await getCartId()
  if (cartId) await setCartId(cartId)
  const cookieStore = await cookies()
  cookieStore.set("_login_destination", checkout === true ? "checkout" : "account", {
    httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "lax", path: "/", maxAge: 60 * 30,
  })
  const result = await sdk.auth.login("customer", "google", {})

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
  countryCode: string
) {
  let jwt: string
  try {
    const tokenResp = await sdk.auth.callback("customer", "google", { code, state })
    if (typeof tokenResp !== "string") {
      console.error("[google] unexpected MFA challenge response")
      redirect(`/account?error=mfa_required`)
    }
    jwt = tokenResp
  } catch (e) {
    if (isNextRedirect(e)) throw e
    console.error("[google] auth callback failed:", e)
    redirect(`/account?error=callback_failed`)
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
      redirect(`/account?error=customer_create_failed`)
    }
  }

  await setAuthToken(finalToken)
  const customerCacheTag = await getCacheTag("customers")
  revalidateTag(customerCacheTag)
  await transferCart()
  const cookieStore = await cookies()
  const checkout = cookieStore.get("_login_destination")?.value === "checkout"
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

export async function signout(countryCode: string) {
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

  if (!cartId) {
    return
  }

  const headers = await getAuthHeaders()

  await sdk.store.cart.transferCart(cartId, {}, headers)

  const cartCacheTag = await getCacheTag("carts")
  revalidateTag(cartCacheTag)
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
    phone: formData.get("phone") as string,
    is_default_billing: isDefaultBilling,
    is_default_shipping: isDefaultShipping,
  }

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

  const next = {
    ...(await getCacheOptions("customers")),
  }

  return sdk.client
    .fetch<{ addresses: HttpTypes.StoreCustomerAddress[] }>(
      `/store/customers/me/addresses`,
      {
        method: "GET",
        headers,
        next,
        cache: "force-cache",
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
  } as HttpTypes.StoreUpdateCustomerAddress

  const phone = formData.get("phone") as string

  if (phone) {
    address.phone = phone
  }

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
