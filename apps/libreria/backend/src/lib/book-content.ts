import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

export function contentQuery(value: unknown): string {
  if (typeof value !== "string" || value.length > 120) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Busca una palabra o frase de 3 a 120 caracteres.")
  const query = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim()
  if (query.length < 3) throw new MedusaError(MedusaError.Types.INVALID_DATA, "La búsqueda debe tener al menos 3 caracteres.")
  return query
}

export function contentInteger(value: unknown, fallback: number, maximum: number, minimum = 0): number {
  if (value === undefined) return fallback
  if (typeof value !== "string" || !/^\d+$/.test(value) || Number(value) > maximum || Number(value) < minimum) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Paginación del contenido inválida.")
  }
  return Number(value)
}

async function directus<T>(path: string, query: URLSearchParams, fetchImpl: typeof fetch): Promise<T> {
  const base = process.env.DIRECTUS_URL, token = process.env.DIRECTUS_TOKEN
  if (!base || !token) throw new Error("Falta la conexión editorial de Directus")
  const response = await fetchImpl(`${base.replace(/\/$/, "")}/items/${path}?${query}`, {
    headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000),
  })
  if (response.status === 404) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Libro no encontrado.")
  if (!response.ok) throw new Error(`Directus contenido HTTP ${response.status}`)
  return (await response.json() as { data: T }).data
}

export async function productContentBookId(scope: MedusaContainer, productId: string): Promise<string> {
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product", fields: ["id", "metadata"], filters: { id: productId },
  })
  const bookId = data[0]?.metadata?.directus_book_id
  if (typeof bookId !== "string" || !/^[a-f0-9-]{36}$/i.test(bookId)) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "El producto no tiene un libro de Directus asociado.")
  }
  return bookId
}

/** Return bounded excerpts, not the complete book or a whole search index. */
export function contentExcerpt(text: string, normalizedQuery: string): string {
  const characters = Array.from(text)
  let normalized = ""
  const offsets: number[] = []
  characters.forEach((character, index) => {
    const plain = character.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    for (const part of plain) {
      if (/[\p{L}\p{N}]/u.test(part)) { normalized += part; offsets.push(index) }
      else if (normalized && !normalized.endsWith(" ")) { normalized += " "; offsets.push(index) }
    }
  })
  const match = normalized.indexOf(normalizedQuery)
  const start = Math.max(0, (offsets[match] ?? 0) - 120)
  return `${start ? "…" : ""}${characters.slice(start, start + 480).join("")}${characters.length > start + 480 ? "…" : ""}`
}

type Chunk = { id: string; position: number; character_offset: number; content: string;
  book_id: { id: string; title?: string; isbn13?: string } }

export async function searchBookContent(query: string, { bookId, limit = 10, offset = 0 }: {
  bookId?: string; limit?: number; offset?: number
} = {}, fetchImpl: typeof fetch = fetch) {
  const q = contentQuery(query)
  const params = new URLSearchParams({
    "filter[search_text][_contains]": q,
    fields: "id,position,character_offset,content,book_id.id,book_id.title,book_id.isbn13",
    limit: String(limit + 1), offset: String(offset), sort: "book_id,position",
  })
  if (bookId) params.set("filter[book_id][_eq]", bookId)
  const chunks = await directus<Chunk[]>("book_content_chunks", params, fetchImpl)
  return { query, results: chunks.slice(0, limit).map(chunk => ({
    book_id: chunk.book_id.id, title: chunk.book_id.title ?? "", isbn: chunk.book_id.isbn13 ?? null,
    chunk_id: chunk.id, position: chunk.position, character_offset: chunk.character_offset,
    excerpt: contentExcerpt(chunk.content, q),
  })), limit, offset, has_more: chunks.length > limit }
}

export async function readBookContent(bookId: string, offset = 0, limit = 10000, fetchImpl: typeof fetch = fetch) {
  const book = await directus<{ id: string; title: string; content?: string | null }>(
    `books/${encodeURIComponent(bookId)}`, new URLSearchParams({ fields: "id,title,content" }), fetchImpl)
  // Count Unicode characters without allocating an array for an entire novel.
  const page: string[] = []
  let total = 0
  for (const character of book.content ?? "") {
    if (total >= offset && total < offset + limit) page.push(character)
    total++
  }
  return { book_id: book.id, title: book.title, content: page.join(""),
    offset, limit, total_characters: total, has_more: offset + limit < total }
}
