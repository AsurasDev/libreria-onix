import type { MedusaContainer } from "@medusajs/framework/types"
import { contentQuery, contentInteger, contentExcerpt, searchBookContent, readBookContent, productContentBookId } from "../../../src/lib/book-content"

describe("internal full book content", () => {
  beforeEach(() => { process.env.DIRECTUS_URL = "https://directus.test"; process.env.DIRECTUS_TOKEN = "private-test" })
  it("normalizes case and accents and rejects empty or wildcard-only queries", () => {
    expect(contentQuery("  BRÚJULA, de   tinta!  ")).toBe("brujula de tinta")
    for (const value of [undefined, ["a"], "%%", "ab", "a".repeat(121)]) expect(() => contentQuery(value)).toThrow()
  })
  it("bounds pagination", () => {
    expect(contentInteger(undefined, 10, 20, 1)).toBe(10)
    expect(contentInteger("20", 10, 20, 1)).toBe(20)
    expect(contentInteger("0", 10, 20)).toBe(0)
    for (const value of ["0", "21", "1.2", "-1", ["10"]]) expect(() => contentInteger(value, 10, 20, 1)).toThrow()
  })
  it("returns the match after repeated punctuation and emojis", () => {
    const text = "Texto. ".repeat(90) + "…".repeat(600) + "🙂 Brújula de tinta al final. " + "Después. ".repeat(100)
    const excerpt = contentExcerpt(text, "brujula de tinta")
    expect(excerpt).toContain("Brújula de tinta")
    expect(Array.from(excerpt).length).toBeLessThanOrEqual(482)
  })
  it("searches indexed chunks and only returns bounded excerpts", async () => {
    const rows = Array.from({ length: 3 }, (_, i) => ({ id: `chunk-${i}`, position: i, character_offset: 1800*i,
      content: "Brújula de tinta. ".repeat(120), book_id: { id: "book", title: "Cuaderno", isbn13: null } }))
    const fetchImpl = jest.fn().mockResolvedValue({ ok: true, json: async () => ({data: rows}) })
    const result = await searchBookContent("BRÚJULA de tinta", { bookId: "book", limit: 2 }, fetchImpl)
    const url = new URL(fetchImpl.mock.calls[0][0])
    expect(url.pathname).toBe("/items/book_content_chunks")
    expect(url.searchParams.get("filter[search_text][_contains]")).toBe("brujula de tinta")
    expect(url.searchParams.get("filter[book_id][_eq]")).toBe("book")
    expect(url.searchParams.get("limit")).toBe("3")
    expect(result.results).toHaveLength(2)
    expect(result.has_more).toBe(true)
    expect(result.results[0]).not.toHaveProperty("content")
    expect(result.results[0].excerpt.length).toBeLessThanOrEqual(482)
  })
  it("reads Unicode-character pages and handles empty books", async () => {
    const fetchImpl = jest.fn().mockResolvedValue({ ok: true, json: async () => ({data:{id:"book",title:"Cuaderno",content:"A🙂BC"}}) })
    expect(await readBookContent("book",1,2,fetchImpl)).toMatchObject({content:"🙂B",total_characters:4,has_more:true})
    fetchImpl.mockResolvedValue({ok:true,json:async()=>({data:{id:"book",title:"Vacío",content:null}})})
    expect(await readBookContent("book",0,10,fetchImpl)).toMatchObject({content:"",total_characters:0,has_more:false})
  })
  it("surfaces upstream errors", async () => {
    const fetchImpl = jest.fn().mockResolvedValue({ok:false,status:503})
    await expect(searchBookContent("tinta", {}, fetchImpl)).rejects.toThrow("HTTP 503")
  })
  it("fails closed without Directus and maps missing resources to not found", async () => {
    const url = process.env.DIRECTUS_URL, token = process.env.DIRECTUS_TOKEN
    delete process.env.DIRECTUS_URL; delete process.env.DIRECTUS_TOKEN
    await expect(searchBookContent("tinta", {}, jest.fn())).rejects.toThrow("conexión editorial")
    process.env.DIRECTUS_URL = url; process.env.DIRECTUS_TOKEN = token
    const fetchImpl = jest.fn().mockResolvedValue({ok:false,status:404})
    await expect(readBookContent("missing",0,1,fetchImpl)).rejects.toThrow("Libro no encontrado")
  })
  it("covers absent matches, optional chunk metadata and every default argument", async () => {
    expect(contentExcerpt("Texto breve", "ausente")).toBe("Texto breve")
    const spy = jest.spyOn(global,"fetch").mockResolvedValue({ok:true,json:async()=>({data:[{
      id:"chunk",position:0,character_offset:0,content:"Tinta visible",book_id:{id:"book"},
    }]})} as Response)
    try {
      const search = await searchBookContent("tinta")
      expect(search).toMatchObject({limit:10,offset:0,has_more:false})
      expect(search.results[0]).toMatchObject({title:"",isbn:null})
      spy.mockResolvedValue({ok:true,json:async()=>({data:{id:"book",title:"Corto",content:"abc"}})} as Response)
      expect(await readBookContent("book")).toMatchObject({content:"abc",offset:0,limit:10000,has_more:false})
    } finally { spy.mockRestore() }
  })
  it("resolves the Directus book from Medusa product metadata", async () => {
    const graph=jest.fn().mockResolvedValue({data:[{metadata:{directus_book_id:"eea87bf3-d0af-4b3e-ac46-7f9ea2edd847"}}]})
    const scope={resolve:()=>({graph})} as unknown as MedusaContainer
    expect(await productContentBookId(scope,"prod-demo")).toBe("eea87bf3-d0af-4b3e-ac46-7f9ea2edd847")
    graph.mockResolvedValue({data:[]})
    await expect(productContentBookId(scope,"missing")).rejects.toThrow("no tiene")
  })
})
