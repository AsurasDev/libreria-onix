import type { WishlistEntry } from "@lib/data/wishlist"
import type { Book } from "../data/books"
import { productBookPath } from "./book-url"

/** One row of «Guardados» or «Quiero que lo traigan», small enough to cross into a client component. */
export type AccountListEntry = {
  productId: string
  title: string
  author: string
  href: string | null
  coverUrl?: string
  color: string
  fg: string
  /** COP price of the sellable offer; null when the book left the catalog. */
  price: number | null
  /** Local variant with stock, for «Añadir a la bolsa». */
  localVariantId: string | null
  origin: "local" | "import" | null
  stage: "evaluacion" | "camino" | "local" | null
  interestAllowed: boolean
  leadDays?: number
  count: number
  notify: boolean
}

/**
 * Origin, stage and count come from GET /store/wishlist (the backend resolves
 * them); the catalog book only adds price, cover and the local variant.
 */
export function toAccountEntry(item: WishlistEntry, book: Book | undefined): AccountListEntry {
  // This store sells one offer per book: it is the local one when the backend reports local stock.
  const localVariantId = item.origin === "local" && book?.variantId && book.stock > 0 ? book.variantId : null
  return {
    productId: item.product_id,
    title: item.product?.title ?? book?.title ?? "Libro fuera del catálogo",
    author: item.product?.metadata.author ?? book?.author ?? "",
    href: book ? `/producto/${book.slug}` : item.product ? productBookPath(item.product) : null,
    coverUrl: book?.coverUrl ?? item.product?.thumbnail ?? undefined,
    color: book?.color ?? "#D9C58A",
    fg: book?.fg ?? "#0F0F10",
    price: book ? book.price : null,
    localVariantId,
    origin: item.origin,
    stage: item.stage,
    interestAllowed: item.interest === true,
    leadDays: book?.leadDays,
    count: item.count,
    notify: item.notify,
  }
}

export const IMPORT_STAGES = [
  { stage: "evaluacion", label: "En evaluación" },
  { stage: "camino", label: "En camino" },
  { stage: "local", label: "Disponible" },
] as const

/** Index in the three-step bar; an unknown stage is still being evaluated. */
export const stageIndex = (stage: AccountListEntry["stage"]) =>
  stage === "local" ? 2 : stage === "camino" ? 1 : 0
