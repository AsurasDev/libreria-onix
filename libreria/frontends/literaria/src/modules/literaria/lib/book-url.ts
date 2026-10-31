/** Public book URLs; integration handles and SKUs remain stable ISBNs. */
const text = (value: unknown): string => typeof value === "string" ? value : ""
const slugPart = (value: unknown) => text(value).normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")

export function isbnFromBookSlug(slug: string): string | null {
  return slug.match(/(?:^|[-_])isbn[-_]((?:\d{13}|\d{9}[\dXx]))$/)?.[1]?.toUpperCase()
    ?? (/^(?:\d{13}|\d{9}[\dXx])$/.test(slug) ? slug.toUpperCase() : null)
}

export function bookSlug(input: { title?: unknown; author?: unknown; isbn?: unknown; handle?: unknown }): string {
  if (/^(segundazo|filosofica)-/.test(text(input.handle))) return text(input.handle)
  const isbn = text(input.isbn).replace(/[\s-]/g, "").toUpperCase()
  const identifier = isbnFromBookSlug(isbn) ?? isbnFromBookSlug(text(input.handle))
  if (!identifier) return text(input.handle)
  return [slugPart(input.title), slugPart(input.author), `isbn-${identifier}`].filter(Boolean).join("-")
}

export function productBookPath(product: {
  title?: string | null; handle?: string | null; metadata?: Record<string, unknown> | null
}) {
  const slug = bookSlug({ title: product.title, author: product.metadata?.author,
    isbn: product.metadata?.isbn, handle: product.handle })
  return slug ? `/producto/${encodeURIComponent(slug)}` : "/coleccion/todos"
}

export function cartBookPath(item: {
  product?: { title?: string | null; handle?: string | null; metadata?: Record<string, unknown> | null } | null
  product_handle?: string | null; product_title?: string | null
}) {
  // Current product metadata wins over the cart's historical title snapshot.
  return productBookPath(item.product ?? { handle: item.product_handle, title: item.product_title })
}
