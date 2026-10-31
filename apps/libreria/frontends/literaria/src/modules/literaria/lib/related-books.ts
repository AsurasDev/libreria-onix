import type { Book } from "../data/books"
import { listBooksByAuthor, listBooksByCategory } from "@modules/literaria/lib/data"
import { slugify } from "./util"

export async function getRelatedBooks(book: Book, countryCode: string): Promise<Book[]> {
  const authorBooks = book.author
    ? await listBooksByAuthor(slugify(book.author), countryCode).catch(() => []) : []
  const sameAuthor = authorBooks.filter((item) => item.id !== book.id)
  const genreBooks = sameAuthor.length < 6 && book.genre && book.collection
    ? await listBooksByCategory(book.collection, countryCode).catch(() => []) : []
  return Array.from(new Map([...sameAuthor, ...genreBooks]
    .filter((item) => item.id !== book.id).map((item) => [item.id, item])).values()).slice(0, 6)
}
