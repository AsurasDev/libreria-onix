import { completeGoogleSignIn } from "@lib/data/customer"
import { redirect } from "next/navigation"

type Props = {
  params: Promise<{ countryCode: string }>
  searchParams: Promise<{ code?: string; state?: string; error?: string }>
}

export default async function GoogleCallbackPage({ params, searchParams }: Props) {
  const { countryCode } = await params
  const { code, state, error } = await searchParams

  if (error || !code || !state) {
    redirect(`/account?error=google_auth_failed`)
  }

  await completeGoogleSignIn(code, state, countryCode)
}
