import type { WishlistEntry } from "@lib/data/wishlist"
import type { Book } from "@modules/literaria/data/books"
import { toCardBook, type CardBook } from "./card"

/** A saved book as the «Guardados» view draws it: the card plus when it was saved. */
export type SavedBook = CardBook & { savedAt: string }

const time = (value: string) => {
  const ms = Date.parse(value)
  return Number.isNaN(ms) ? -Infinity : ms
}

/** Newest first by `created_at` of /store/wishlist; an unreadable date goes last. */
export const sortSavedNewestFirst = <T extends { savedAt: string }>(books: readonly T[]): T[] =>
  books
    .map((book, index) => ({ book, index, at: time(book.savedAt) }))
    .sort((a, b) => (b.at === a.at ? a.index - b.index : b.at > a.at ? 1 : -1))
    .map(({ book }) => book)

/**
 * Joins the saved rows with the catalog books. A row whose book is not on sale
 * here has no price or cover to draw, so it stays in /account/saved, where it
 * can still be removed.
 */
export function toSavedBooks(entries: readonly WishlistEntry[], books: readonly Book[]): SavedBook[] {
  const byId = new Map(books.map(book => [book.id, book]))
  const seen = new Set<string>()
  const saved: SavedBook[] = []
  for (const entry of entries) {
    const book = byId.get(entry.product_id)
    if (entry.type !== "saved" || !book || seen.has(book.id)) continue
    seen.add(book.id)
    saved.push({ ...toCardBook(book), savedAt: entry.created_at })
  }
  return sortSavedNewestFirst(saved)
}

export type SavedViewState =
  | { kind: "signed-out" }
  | { kind: "empty" }
  | { kind: "books"; books: CardBook[] }

type ViewInput = {
  signedIn: boolean
  /** The reader's saved books from the server, newest first. */
  books: readonly SavedBook[]
  /** Books already on the page; they let a heart just tapped show up without a reload. */
  catalog?: readonly CardBook[]
  /** Saved ids of the wishlist provider, optimistic changes included. */
  savedIds: ReadonlySet<string>
  /** False while the provider could not read the ids; the server list is then shown as it came. */
  known: boolean
}

/**
 * The three states of «Guardados». The provider's ids decide what is shown,
 * so removing ♡ takes the book out at once and a rollback brings it back.
 * Books saved on this page after the server answered come first: they are
 * the newest ones.
 */
export function savedViewState({ signedIn, books, catalog = [], savedIds, known }: ViewInput): SavedViewState {
  if (!signedIn) return { kind: "signed-out" }
  if (!known) return books.length ? { kind: "books", books: [...books] } : { kind: "empty" }
  const listed = new Set(books.map(book => book.id))
  const added: CardBook[] = []
  for (const book of catalog) {
    if (savedIds.has(book.id) && !listed.has(book.id)) {
      listed.add(book.id)
      added.push(book)
    }
  }
  const shown = [...added, ...books.filter(book => savedIds.has(book.id))]
  return shown.length ? { kind: "books", books: shown } : { kind: "empty" }
}

/**
 * Number on the «♡ Guardados» tile: the books the view would show, so the tile
 * and the grid never disagree (an id the store no longer sells is not counted).
 */
export const savedCount = (view: SavedViewState) => (view.kind === "books" ? view.books.length : 0)
