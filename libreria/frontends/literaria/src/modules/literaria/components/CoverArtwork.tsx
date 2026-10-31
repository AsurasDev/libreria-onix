"use client"

import { useState, type ReactNode } from "react"
import { coverImage } from "../lib/cover-image"
import type { Book } from "../data/books"

/** Use the publisher cover everywhere, retaining the typographic fallback. */
export default function CoverArtwork({ book, children, priority = false }: {
  book: Pick<Book, "coverUrl" | "title">
  children: ReactNode
  priority?: boolean
}) {
  const [failedUrl, setFailedUrl] = useState<string>()
  const [originalUrl, setOriginalUrl] = useState<string>()
  if (!book.coverUrl || failedUrl === book.coverUrl) return <>{children}</>
  const image = originalUrl === book.coverUrl ? { src: book.coverUrl } : coverImage(book.coverUrl, priority)
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      {...image}
      fetchPriority={priority ? "high" : "auto"}
      alt={`Portada de ${book.title}`}
      className="book-cover-image"
      onError={() => {
        if (image.src !== book.coverUrl) setOriginalUrl(book.coverUrl)
        else setFailedUrl(book.coverUrl)
      }}
    />
  )
}
