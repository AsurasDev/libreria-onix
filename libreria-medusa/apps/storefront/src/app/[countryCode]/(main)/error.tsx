"use client"

import ErrorPage from "@modules/literaria/components/ErrorPage"

export default function MainError({
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return <ErrorPage reset={reset} />
}
