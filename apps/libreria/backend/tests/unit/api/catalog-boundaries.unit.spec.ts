import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import * as content from "../../../src/lib/book-content"
import * as wishlist from "../../../src/lib/wishlist"
import * as videos from "../../../src/lib/book-videos"
import * as featured from "../../../src/lib/featured-books"
import { GET as search } from "../../../src/api/admin/book-content/search/route"
import { GET as read } from "../../../src/api/admin/book-content/[id]/route"
import { GET as readProduct } from "../../../src/api/admin/products/[id]/content/route"
import { GET as searchProduct } from "../../../src/api/admin/products/[id]/content/search/route"
import { GET as origins } from "../../../src/api/store/book-origins/route"
import { GET as counts } from "../../../src/api/store/interest-counts/route"
import { GET as countProduct } from "../../../src/api/store/products/[id]/interest-count/route"
import { GET as bookVideos } from "../../../src/api/store/book-videos/[id]/route"
import { GET as featuredBooks } from "../../../src/api/store/featured-books/route"

jest.mock("../../../src/lib/book-content", () => ({
  ...jest.requireActual("../../../src/lib/book-content"),
  searchBookContent: jest.fn(), readBookContent: jest.fn(), productContentBookId: jest.fn(),
}))
jest.mock("../../../src/lib/wishlist", () => ({
  ...jest.requireActual("../../../src/lib/wishlist"), publicBookOrigins: jest.fn(), publicInterestCounts: jest.fn(),
}))
jest.mock("../../../src/lib/book-videos", () => ({ fetchBookVideos: jest.fn() }))
jest.mock("../../../src/lib/featured-books", () => ({ FEATURED_BOOK_TAG: "featured", fetchBookQuotes: jest.fn() }))

const bookId = "12345678-1234-1234-1234-123456789012"

function fixture(query: Record<string, unknown> = {}, params = { id: bookId }) {
  const graph = jest.fn().mockResolvedValue({ data: [] })
  const logger = { error: jest.fn() }
  const req = { query, params, publishable_key_context: { sales_channel_ids: ["store"] },
    scope: { resolve: (key: string) => key === ContainerRegistrationKeys.QUERY ? { graph } : logger },
  } as unknown as AuthenticatedMedusaRequest
  const response = { status: jest.fn().mockReturnThis(), json: jest.fn(), setHeader: jest.fn() }
  return { req, res: response as unknown as MedusaResponse, response, graph, logger }
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(content.searchBookContent).mockResolvedValue({ matches: [] } as never)
  jest.mocked(content.readBookContent).mockResolvedValue({ content: "Book" } as never)
  jest.mocked(content.productContentBookId).mockResolvedValue(bookId)
  jest.mocked(wishlist.publicBookOrigins).mockResolvedValue({})
  jest.mocked(wishlist.publicInterestCounts).mockResolvedValue({})
  jest.mocked(videos.fetchBookVideos).mockResolvedValue([])
  jest.mocked(featured.fetchBookQuotes).mockResolvedValue({})
})

test("admin content routes bound pagination, identify the product's book and disable caching", async () => {
  const state = fixture({ q: "hello", offset: "2", limit: "4" })
  await search(state.req, state.res)
  expect(content.searchBookContent).toHaveBeenCalledWith("hello", { limit: 4, offset: 2 })
  await read(state.req, state.res)
  expect(content.readBookContent).toHaveBeenCalledWith(bookId, 2, 4)
  await readProduct(state.req, state.res)
  await searchProduct(state.req, state.res)
  expect(content.productContentBookId).toHaveBeenCalledWith(state.req.scope, bookId)
  expect(content.searchBookContent).toHaveBeenLastCalledWith("hello", { bookId, limit: 4, offset: 2 })
  expect(state.response.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store")
  await expect(read(fixture({}, { id: "invalid" }).req, state.res)).rejects.toThrow("Identificador")
  await expect(search(fixture({ limit: "-1" }).req, state.res)).rejects.toThrow()
})

test.each([origins, counts])("public batch lookups deduplicate identifiers, vary by key and enforce the 100-book bound", async handler => {
  const state = fixture({ product_id: ["book", "book"] })
  await handler(state.req, state.res)
  const mock = handler === origins ? wishlist.publicBookOrigins : wishlist.publicInterestCounts
  expect(mock).toHaveBeenLastCalledWith(state.req.scope, "store", ["book"])
  expect(state.response.setHeader).toHaveBeenCalledWith("Vary", "x-publishable-api-key")
  await handler(fixture({ product_id: "single" }).req, state.res)
  expect(mock).toHaveBeenLastCalledWith(expect.anything(), "store", ["single"])
  await handler(fixture().req, state.res)
  expect(mock).toHaveBeenLastCalledWith(expect.anything(), "store", [])
  await expect(handler(fixture({ product_id: Array.from({ length: 101 }, (_, i) => String(i)) }).req, state.res)).rejects.toThrow("100")
  await expect(handler(fixture({ product_id: [""] }).req, state.res)).rejects.toThrow()
})

test("single-product interest count defaults absent results to zero", async () => {
  const state = fixture()
  await countProduct(state.req, state.res)
  expect(state.response.json).toHaveBeenCalledWith({ count: 0 })
  jest.mocked(wishlist.publicInterestCounts).mockResolvedValue({ [bookId]: 5 })
  await countProduct(state.req, state.res)
  expect(state.response.json).toHaveBeenLastCalledWith({ count: 5 })
})

test("video route blocks unavailable books and foreign channels before fetching editorial data", async () => {
  for (const product of [null, { sales_channels: [{ id: "other" }] }, { sales_channels: [{ id: "store" }], metadata: {} }]) {
    const state = fixture(); state.graph.mockResolvedValue({ data: product ? [product] : [] })
    await bookVideos(state.req, state.res)
    expect(state.response.status).toHaveBeenCalledWith(404)
  }
  expect(videos.fetchBookVideos).not.toHaveBeenCalled()
  const state = fixture()
  const product = { sales_channels: [{ id: "store" }], metadata: { catalog_sync_status: "ready", directus_book_id: bookId } }
  state.graph.mockResolvedValue({ data: [product] })
  await bookVideos(state.req, state.res)
  expect(videos.fetchBookVideos).toHaveBeenCalledWith(bookId)
  delete (product.metadata as Record<string, unknown>).directus_book_id
  await bookVideos(state.req, state.res)
  expect(state.response.json).toHaveBeenLastCalledWith({ videos: [] })
  state.graph.mockRejectedValue(new Error("private database error"))
  await bookVideos(state.req, state.res)
  expect(state.response.status).toHaveBeenCalledWith(503)
  expect(state.response.json).toHaveBeenLastCalledWith({ message: "Videos no disponibles temporalmente" })
})

test("featured books are limited to ready books in this channel with nonempty quotes", async () => {
  const state = fixture()
  const product = { metadata: { catalog_sync_status: "ready", directus_book_id: bookId }, tags: [{ value: "featured" }], sales_channels: [{ id: "store" }] }
  state.graph.mockResolvedValue({ data: [{ ...product, id: "b" }, { ...product, id: "a" },
    { ...product, id: "foreign", sales_channels: [{ id: "other" }] }, { id: "empty" }] })
  jest.mocked(featured.fetchBookQuotes).mockResolvedValue({ [bookId]: ["Quote"] } as never)
  await featuredBooks(state.req, state.res)
  expect(state.response.json).toHaveBeenCalledWith({ featured: [{ product_id: "a", quotes: ["Quote"] }, { product_id: "b", quotes: ["Quote"] }] })
  jest.mocked(featured.fetchBookQuotes).mockRejectedValueOnce(new Error("Directus down"))
  await featuredBooks(state.req, state.res)
  expect(state.response.status).toHaveBeenCalledWith(503)
})
