import type { WishlistEntry } from "@lib/data/wishlist"
import type { Book } from "../data/books"
import { productBookPath } from "./book-url"

/** One row of «Guardados», small enough to cross into a client component. */
export type AccountListEntry = {
  productId: string
  title: string
  author: string
  href: string | null
  coverUrl?: string
  color: string
  fg: string
  /** COP price of the copy on sale; null when the book left the catalog. */
  price: number | null
  /** Variant with a copy in stock, for «Añadir a la bolsa». */
  variantId: string | null
}

/** The wishlist row names the book; the catalog book adds price, cover and the variant on sale. */
export function toAccountEntry(item: WishlistEntry, book: Book | undefined): AccountListEntry {
  return {
    productId: item.product_id,
    title: item.product?.title ?? book?.title ?? "Libro fuera del catálogo",
    author: item.product?.metadata.author ?? book?.author ?? "",
    href: book ? `/producto/${book.slug}` : item.product ? productBookPath(item.product) : null,
    coverUrl: book?.coverUrl ?? item.product?.thumbnail ?? undefined,
    color: book?.color ?? "#D9C58A",
    fg: book?.fg ?? "#0F0F10",
    price: book ? book.price : null,
    variantId: book?.variantId && book.stock > 0 ? book.variantId : null,
  }
}
