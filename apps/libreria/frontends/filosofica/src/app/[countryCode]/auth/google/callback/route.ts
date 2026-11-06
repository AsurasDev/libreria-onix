import { completeGoogleSignIn } from "@lib/data/customer"
import { redirect } from "next/navigation"
import { NextRequest } from "next/server"
import { isSeparateBookstore } from "@lib/store-brand"
import { sdk } from "@lib/config"
import { loginErrorPath } from "@lib/data/login-errors"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ countryCode: string }> }
) {
  const { countryCode } = await params
  const code = request.nextUrl.searchParams.get("code")
  const state = request.nextUrl.searchParams.get("state")
  const error = request.nextUrl.searchParams.get("error")

  if (error || !code || !state) {
    // Only a fixed code is forwarded; Google's own error text and any code/state stay out of the URL.
    const destination = request.cookies.get("_login_destination")?.value
    redirect(loginErrorPath(error === "access_denied" ? "google_cancelled" : "google_auth_failed", destination))
  }

  if (!isSeparateBookstore) {
    const { destination } = await sdk.client.fetch<{ destination: string | null }>(
      `/hooks/bookstore-auth/destination?state=${encodeURIComponent(state)}`, { cache: "no-store" }
    )
    if (destination) {
      const target = new URL(destination)
      target.searchParams.set("code", code)
      target.searchParams.set("state", state)
      redirect(target.toString())
    }
  }
  await completeGoogleSignIn(code, state, countryCode)
}
