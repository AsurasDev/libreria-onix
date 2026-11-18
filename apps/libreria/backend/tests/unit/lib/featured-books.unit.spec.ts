import { readerQuotes, fetchBookQuotes } from "../../../src/lib/featured-books"

describe("reader excerpts", () => {
  it("orders excerpts and excludes review quotes, restricted audiences and empty content", () => {
    const rows = [
      { id: "b", book_id: "book", text_type: "14", content: "Segundo", sequence_number: 2 },
      { id: "a", book_id: "book", text_type: "14", content: "Primero", content_audience: "03", sequence_number: 1 },
      { id: "review", book_id: "book", text_type: "06", content: "Crítica" },
      { id: "private", book_id: "book", text_type: "14", content: "Privado", content_audience: "02" },
      { id: "empty", book_id: "book", text_type: "14", content: "<p>&nbsp;</p>" },
    ]
    expect(readerQuotes(rows)).toEqual({ book: [{ id: "a", content: "Primero" }, { id: "b", content: "Segundo" }] })
  })
  it("does not contact Directus when there are no featured books", async () => {
    const fetcher = jest.fn()
    expect(await fetchBookQuotes([], fetcher)).toEqual({})
    expect(fetcher).not.toHaveBeenCalled()
  })
  it("fails visibly on a permissions error rather than publishing fallback content", async () => {
    process.env.DIRECTUS_URL = "https://directus.example.test"
    process.env.DIRECTUS_TOKEN = "test"
    const fetcher = jest.fn().mockResolvedValue({ ok: false, status: 403 })
    await expect(fetchBookQuotes(["book"], fetcher)).rejects.toThrow("HTTP 403")
  })
  it("reads additional pages without losing excerpts", async () => {
    process.env.DIRECTUS_URL = "https://directus.example.test"
    process.env.DIRECTUS_TOKEN = "test"
    const page = Array.from({ length: 100 }, (_, i) => ({ id: String(i).padStart(3, "0"), book_id: "book", text_type: "14", content: "Cita", sequence_number: i }))
    const fetcher = jest.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: page }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: [{ ...page[0], id: "last", sequence_number: 100 }] }) })
    expect((await fetchBookQuotes(["book"], fetcher)).book).toHaveLength(101)
    expect(fetcher.mock.calls[1][0]).toContain("offset=100")
  })

})
