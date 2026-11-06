"use server"

import { isbnFromBookSlug } from "./book-url"
import { cache } from "react"
import { listBookOrigins, listProducts } from "@lib/data/products"
import type { Author, Book, Publisher } from "../data/books"
import {
  getAuthorCategories,
  getAuthorCategoryBySlug,
  getPublishers,
  getPublisherBySlug,
} from "../data/medusa-client"
import { isPublicCatalogProduct, productToBook } from "./book-adapter"

const FIELDS =
  "*variants.calculated_price,+variants.inventory_quantity,+metadata,+categories,+categories.handle,*images"

type CatalogProduct = Parameters<typeof productToBook>[0]

/** Attaches the backend's origin report; a book it did not report keeps none (no interest offered). */
async function withBookOrigins(products: CatalogProduct[]): Promise<CatalogProduct[]> {
  if (!products.length) return products
  const origins = await listBookOrigins(products.map(p => p.id))
  return products.map(p => (origins[p.id] ? { ...p, book_origin: origins[p.id] } as CatalogProduct : p))
}

const publicBooks = async (products: CatalogProduct[]): Promise<Book[]> =>
  (await withBookOrigins(products.filter(isPublicCatalogProduct))).map(productToBook)

export const listAllBooks = cache(async (countryCode: string): Promise<Book[]> => {
  const { response } = await listProducts({
    countryCode,
    fetchAll: true,
    queryParams: { fields: `${FIELDS},-description` },
  })
  // Listings never render long descriptions or detailed bibliographic arrays.
  // Keep the full record in getBookByHandle for the product page only.
  return (await publicBooks(response.products)).map(({ description: _description, subjects: _subjects, territories: _territories,
    originalPriceReference: _originalPriceReference, ...book }) => book)
})

export const getBookByHandle = cache(async function getBookByHandle(
  handle: string,
  countryCode: string
): Promise<Book | null> {
  const { response } = await listProducts({
    countryCode,
    queryParams: { limit: 1, handle: /^(segundazo|filosofica)-/.test(handle) ? handle : isbnFromBookSlug(handle) ?? handle, fields: FIELDS },
  })
  const [book] = await publicBooks(response.products)
  return book ?? null
})

/** Books for the account lists (price, local variant, origin), in one catalog query. */
export async function listBooksByIds(ids: string[], countryCode: string): Promise<Book[]> {
  const unique = Array.from(new Set(ids)).slice(0, 100)
  if (!unique.length) return []
  try {
    const { response } = await listProducts({
      countryCode,
      queryParams: { id: unique, limit: unique.length, fields: `${FIELDS},-description` },
    })
    return await publicBooks(response.products)
  } catch {
    console.warn("Failed to fetch the books of an account list")
    return []
  }
}

export async function listBooksByCategory(
  categoryHandle: string,
  countryCode: string
): Promise<Book[]> {
  // Same products as the full catalog: reuse the per-request cached list so the
  // page and its generateMetadata share one fetch.
  const books = await listAllBooks(countryCode)
  return books.filter((book) => book.collection === categoryHandle)
}

export async function listBooksByAuthor(
  authorSlug: string,
  countryCode: string
): Promise<Book[]> {
  try {
    const authorCategory = await getAuthorCategoryBySlug(authorSlug)
    if (!authorCategory) return []

    const { response } = await listProducts({
      countryCode,
      fetchAll: true,
      queryParams: {
        category_id: [authorCategory.id],
        fields: FIELDS,
      } as Parameters<typeof listProducts>[0]["queryParams"],
    })
    return await publicBooks(response.products)
  } catch {
    console.warn(`Failed to fetch books from author category ${authorSlug}`)
    return []
  }
}

export async function listBooksByPublisher(
  publisherSlug: string,
  countryCode: string
): Promise<Book[]> {
  const books = await listAllBooks(countryCode)
  return books.filter((book) => slugify(book.publisher) === publisherSlug)
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
}

export async function getAllAuthors(): Promise<Author[]> {
  try {
    const categories = await getAuthorCategories()
    return categories.map((category) => ({
      slug: category.handle,
      name: category.name,
      country: category.metadata?.country,
      born: category.metadata?.born,
      died: category.metadata?.died,
      bio: category.metadata?.bio,
      image: category.metadata?.image,
    }))
  } catch {
    console.warn("Failed to fetch author categories from Medusa")
    return []
  }
}

export async function getAllPublishers(): Promise<Publisher[]> {
  try {
    return await getPublishers()
  } catch {
    console.warn("Failed to fetch publisher categories from Medusa")
    return []
  }
}

export async function getPublisher(
  slug: string
): Promise<Publisher | undefined> {
  try {
    return (await getPublisherBySlug(slug)) ?? undefined
  } catch {
    console.warn(`Failed to fetch publisher ${slug} from Medusa`)
    return undefined
  }
}

export async function getAuthor(slug: string): Promise<Author | undefined> {
  try {
    const category = await getAuthorCategoryBySlug(slug)
    if (!category) return undefined
    return {
      slug: category.handle,
      name: category.name,
      country: category.metadata?.country,
      born: category.metadata?.born,
      died: category.metadata?.died,
      bio: category.metadata?.bio,
      image: category.metadata?.image,
    }
  } catch {
    console.warn(`Failed to fetch author category ${slug}`)
    return undefined
  }
}
