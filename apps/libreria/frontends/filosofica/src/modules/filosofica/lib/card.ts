import type { Book } from "@modules/literaria/data/books"

/** The book fields a home card renders; small enough to send from the server. */
export type CardBook = Pick<Book, "id" | "slug" | "title" | "author" | "publisher" | "price" | "color" | "fg" | "stock">
  & Partial<Pick<Book, "coverUrl" | "variantId" | "allowBackorder" | "origin" | "importStage" | "interestAllowed" | "year" | "collection" | "genre">>

/** Keeps only the card fields, so long descriptions never reach the client. */
export const toCardBook = (book: Book): CardBook => ({
  id: book.id, slug: book.slug, title: book.title, author: book.author, publisher: book.publisher,
  price: book.price, color: book.color, fg: book.fg, stock: book.stock, coverUrl: book.coverUrl,
  variantId: book.variantId, allowBackorder: book.allowBackorder, origin: book.origin ?? null,
  importStage: book.importStage ?? null, interestAllowed: book.interestAllowed === true, year: book.year,
  collection: book.collection, genre: book.genre,
})

export const bookHref = (book: Pick<CardBook, "slug">) => `/producto/${book.slug}`

/**
 * "+ Añadir" only when the bag can take the book: a variant and stock, or a
 * backorder. Otherwise the card links to the product page, which explains why.
 */
export const canAddToBag = (book: Pick<CardBook, "variantId" | "stock" | "allowBackorder">) =>
  !!book.variantId && (book.stock > 0 || book.allowBackorder === true)

/** Cover number: the card position, two digits ("№ 01"); none without a position. */
export const coverNumber = (index?: number) =>
  typeof index === "number" && Number.isInteger(index) && index >= 0
    ? `№ ${String(index + 1).padStart(2, "0")}`
    : ""

export const cardLabel = (book: Pick<CardBook, "title" | "author">) =>
  book.author ? `${book.title}, de ${book.author}` : book.title

export type AddState = "idle" | "pending" | "added" | "error"

export const addButtonText = (state: AddState) =>
  state === "pending" ? "Añadiendo…" : state === "added" ? "✓ En la bolsa" : "+ Añadir"
