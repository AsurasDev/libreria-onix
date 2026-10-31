"use client"

import { useState, type ReactNode } from "react"
import type { Book } from "../data/books"

/** Use the publisher cover everywhere, retaining the typographic fallback. */
export default function CoverArtwork({ book, children, priority = false }: {
  book: Pick<Book, "coverUrl" | "title">
  children: ReactNode
  priority?: boolean
}) {
  const [failedUrl, setFailedUrl] = useState<string>()
  if (!book.coverUrl || failedUrl === book.coverUrl) return <>{children}</>
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      src={book.coverUrl}
      alt={`Portada de ${book.title}`}
      className="book-cover-image"
      onError={() => setFailedUrl(book.coverUrl)}
    />
  )
}
