import { completeGoogleSignIn } from "@lib/data/customer"
import { redirect } from "next/navigation"
import { NextRequest } from "next/server"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ countryCode: string }> }
) {
  const { countryCode } = await params
  const code = request.nextUrl.searchParams.get("code")
  const state = request.nextUrl.searchParams.get("state")
  const error = request.nextUrl.searchParams.get("error")

  if (error || !code || !state) {
    redirect(`/account?error=google_auth_failed`)
  }

  await completeGoogleSignIn(code, state, countryCode)
}
