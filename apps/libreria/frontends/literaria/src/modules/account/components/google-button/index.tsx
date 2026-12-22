"use client"

import { signInWithGoogle } from "@lib/data/customer"
import { useTransition } from "react"
import GoogleMark from "./google-mark"

const GoogleButton = ({ label = "Continuar con Google", checkout = false }: { label?: string; checkout?: boolean }) => {
  const [isPending, startTransition] = useTransition()

  return (
    <button
      type="button"
      disabled={isPending}
      onClick={() => startTransition(() => signInWithGoogle(checkout))}
      className="w-full mt-4 flex items-center justify-center gap-x-2 border border-ui-border-base rounded-md py-2 px-4 text-base-regular text-ui-fg-base hover:bg-ui-bg-base-hover disabled:opacity-60"
      data-testid="google-sign-in-button"
    >
      <GoogleMark />
      {isPending ? "Redirigiendo…" : label}
    </button>
  )
}

export default GoogleButton
