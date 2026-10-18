export const FEATURED_BOOK_TAG = "destacado-home"
export type BookQuote = { id: string; content: string }
type TextContent = { id: string; book_id: string; text_type: string; content_audience?: string | null; content?: string; sequence_number?: number | null }

/** Only excerpts intended for readers may be published on the storefront. */
export function readerQuotes(rows: TextContent[]): Record<string, BookQuote[]> {
  const result: Record<string, BookQuote[]> = {}
  for (const row of [...rows].sort((a, b) => (a.sequence_number ?? 0) - (b.sequence_number ?? 0) || a.id.localeCompare(b.id))) {
    if (row.text_type !== "14" || ![null, undefined, "00", "03"].includes(row.content_audience) ||
        typeof row.content !== "string" || !row.content.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim()) continue
    ;(result[row.book_id] ??= []).push({ id: row.id, content: row.content })
  }
  return result
}

export async function fetchBookQuotes(bookIds: string[], fetchImpl: typeof fetch = fetch): Promise<Record<string, BookQuote[]>> {
  if (!bookIds.length) return {}
  const base = process.env.DIRECTUS_URL
  const token = process.env.DIRECTUS_TOKEN
  if (!base || !token) throw new Error("Falta la conexión editorial de Directus")
  const rows: TextContent[] = []
  // Bounded pages: no truncation when a book has several excerpts.
  for (let offset = 0; ; offset += 100) {
    const query = new URLSearchParams({
      "filter[book_id][_in]": bookIds.join(","), "filter[text_type][_eq]": "14",
      fields: "id,book_id,text_type,content_audience,content,sequence_number",
      sort: "sequence_number,id", limit: "100", offset: String(offset),
    })
    const response = await fetchImpl(`${base.replace(/\/$/, "")}/items/text_contents?${query}`, {
      headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) throw new Error(`Directus citas respondió HTTP ${response.status}`)
    const page = ((await response.json()) as { data: TextContent[] }).data
    rows.push(...page)
    if (page.length < 100) break
  }
  return readerQuotes(rows)
}
