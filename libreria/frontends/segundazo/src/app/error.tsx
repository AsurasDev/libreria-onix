"use client"

import ErrorPage from "@modules/literaria/components/ErrorPage"

// Covers routes without a Shell (checkout, auth callback); the raw error is never shown.
export default function RootError({
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return <ErrorPage standalone reset={reset} />
}
