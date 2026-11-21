import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { WISHLIST_MODULE } from "../../../src/modules/wishlist"
import { GET as listWishlist, POST as addWishlist } from "../../../src/api/store/wishlist/route"
import { DELETE as removeWishlist, PATCH as patchWishlist } from "../../../src/api/store/wishlist/[product_id]/route"
import { GET as wishlistIds } from "../../../src/api/store/wishlist/ids/route"
import { POST as setStage } from "../../../src/api/admin/import-interest/[product_id]/stage/route"
import { addWishlistItemWorkflow } from "../../../src/workflows/add-wishlist-item"
import { removeWishlistItemWorkflow } from "../../../src/workflows/remove-wishlist-item"
import { setImportStageWorkflow } from "../../../src/workflows/set-import-stage"
import { resolveBookOrigins } from "../../../src/lib/book-origin"
import { countInterest, setInterestNotify } from "../../../src/lib/wishlist"

jest.mock("../../../src/workflows/add-wishlist-item", () => ({ addWishlistItemWorkflow: jest.fn() }))
jest.mock("../../../src/workflows/remove-wishlist-item", () => ({ removeWishlistItemWorkflow: jest.fn() }))
jest.mock("../../../src/workflows/set-import-stage", () => ({ setImportStageWorkflow: jest.fn() }))
jest.mock("../../../src/lib/book-origin", () => ({ resolveBookOrigins: jest.fn() }))
jest.mock("../../../src/lib/wishlist", () => ({
  countInterest: jest.fn(),
  isWishlistItemType: jest.fn((value: unknown) => value === "saved" || value === "interest"),
  productIdParam: jest.fn((value: unknown) => {
    if (typeof value !== "string" || !value) throw new Error("invalid product")
    return value
  }),
  requestChannel: jest.fn(() => "channel"),
  setInterestNotify: jest.fn(),
}))

const workflow = (result: unknown) => ({ run: jest.fn().mockResolvedValue({ result }) })

function response() {
  const res = { setHeader: jest.fn(), json: jest.fn(), status: jest.fn().mockReturnThis() }
  return res as unknown as MedusaResponse & typeof res
}

function request(service: Record<string, jest.Mock>, overrides: Record<string, unknown> = {}) {
  const query = { graph: jest.fn().mockResolvedValue({ data: [{ id: "product", title: "Book", handle: "book",
    thumbnail: null, metadata: { author: "Author" }, status: "published", sales_channels: [{ id: "channel" }] }] }) }
  const dependencies: Record<string, unknown> = { [WISHLIST_MODULE]: service, [ContainerRegistrationKeys.QUERY]: query }
  const req = { query: {}, params: { product_id: "product" }, body: {}, auth_context: { actor_id: "customer" },
    scope: { resolve: (key: string) => dependencies[key] }, ...overrides }
  return { req: req as unknown as AuthenticatedMedusaRequest, query }
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(resolveBookOrigins).mockResolvedValue(new Map([["product", { origin: "import", stage: "camino", interest: true }]]) as never)
  jest.mocked(countInterest).mockResolvedValue({ product: 3 })
  jest.mocked(setInterestNotify).mockResolvedValue({ id: "item", notify: false } as never)
  jest.mocked(addWishlistItemWorkflow).mockReturnValue(workflow({ id: "added" }) as never)
  jest.mocked(removeWishlistItemWorkflow).mockReturnValue(workflow({ removed: true }) as never)
  jest.mocked(setImportStageWorkflow).mockReturnValue(workflow({ product_id: "product", stage: "local" }) as never)
})

test("wishlist list returns only channel-published details while retaining removable missing items", async () => {
  const service = {
    listWishlists: jest.fn().mockResolvedValue([{ id: "wishlist" }]),
    listAndCountWishlistItems: jest.fn().mockResolvedValue([[
      { id: "one", product_id: "product", type: "interest", notify: true, notified_at: null, created_at: "now" },
      { id: "two", product_id: "missing", type: "saved", notify: false, notified_at: null, created_at: "then" },
    ], 2]),
  }
  const { req } = request(service, { query: { type: "interest", offset: "0" } })
  const res = response()
  await listWishlist(req, res)
  expect(service.listAndCountWishlistItems).toHaveBeenCalledWith({ wishlist_id: "wishlist", type: "interest" },
    { take: 100, skip: 0, order: { created_at: "DESC" } })
  expect(res.json).toHaveBeenCalledWith({ items: [
    expect.objectContaining({ product_id: "product", product: expect.objectContaining({ title: "Book" }), origin: "import", count: 3 }),
    expect.objectContaining({ product_id: "missing", product: null, origin: null, count: 0 }),
  ], count: 2, offset: 0, limit: 100 })
  expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store")
})

test("wishlist list is empty without a customer list and rejects invalid pagination", async () => {
  const service = { listWishlists: jest.fn().mockResolvedValue([]), listAndCountWishlistItems: jest.fn() }
  const empty = request(service)
  const res = response()
  await listWishlist(empty.req, res)
  expect(res.json).toHaveBeenCalledWith({ items: [], count: 0, offset: 0, limit: 100 })
  const invalid = request(service, { query: { offset: "-1" } })
  await expect(listWishlist(invalid.req, response())).rejects.toThrow("Página inválida")
  for (const offset of ["NaN", "1.5"]) {
    await expect(listWishlist(request(service,{query:{offset}}).req,response())).rejects.toThrow("Página inválida")
  }
  await expect(listWishlist(request(service,{query:{type:"other"}}).req,response())).rejects.toThrow("Lista inválida")
})

test("wishlist add, delete and notice update forward customer, channel and validated product identity", async () => {
  const service = { listWishlists: jest.fn() }
  const add = request(service, { body: { product_id: "product", type: "interest", notify: true } })
  const addRes = response()
  await addWishlist(add.req, addRes)
  const addFlow = jest.mocked(addWishlistItemWorkflow).mock.results[0].value as ReturnType<typeof workflow>
  expect(addFlow.run).toHaveBeenCalledWith({ input: { customer_id: "customer", sales_channel_id: "channel",
    product_id: "product", type: "interest", notify: true } })
  expect(addRes.status).toHaveBeenCalledWith(200)
  expect(addRes.json).toHaveBeenCalledWith({ item: { id: "added" }, interest_count: 3 })

  const remove = request(service, { query: { type: "saved" } })
  const removeRes = response()
  await removeWishlist(remove.req, removeRes)
  const removeFlow = jest.mocked(removeWishlistItemWorkflow).mock.results[0].value as ReturnType<typeof workflow>
  expect(removeFlow.run).toHaveBeenCalledWith({ input: { customer_id: "customer", sales_channel_id: "channel",
    product_id: "product", type: "saved" } })
  expect(removeRes.json).toHaveBeenCalledWith({ removed: true })

  const patch = request(service, { body: { type: "interest", notify: false } })
  const patchRes = response()
  await patchWishlist(patch.req, patchRes)
  expect(setInterestNotify).toHaveBeenCalledWith(patch.req.scope, { customerId: "customer", channelId: "channel",
    productId: "product", notify: false })
  expect(patchRes.json).toHaveBeenCalledWith({ item: { id: "item", notify: false } })

  const saved=request(service,{body:{product_id:"product",type:"saved"}});const savedRes=response()
  await addWishlist(saved.req,savedRes)
  expect(savedRes.json).toHaveBeenCalledWith({item:{id:"added"},interest_count:null})
  await expect(addWishlist(request(service,{body:{product_id:"product",type:"other"}}).req,response())).rejects.toThrow("Lista inválida")
  await expect(addWishlist(request(service,{body:{product_id:"product",type:"saved",notify:"yes"}}).req,response())).rejects.toThrow("Aviso inválido")
})

test("wishlist id hydration separates saved books and import interests", async () => {
  const service = { listWishlists: jest.fn().mockResolvedValue([{ id: "wishlist" }]),
    listWishlistItems: jest.fn().mockResolvedValue([
      { type: "saved", product_id: "saved" }, { type: "interest", product_id: "interest", notify: true },
    ]) }
  const { req } = request(service)
  const res = response()
  await wishlistIds(req, res)
  expect(res.json).toHaveBeenCalledWith({ saved: ["saved"], interest: [{ product_id: "interest", notify: true }] })
})

test("admin stage route validates and forwards the authenticated editor", async () => {
  const { req } = request({}, { body: { stage: "local" } })
  const res = response()
  await setStage(req, res)
  const stageFlow = jest.mocked(setImportStageWorkflow).mock.results[0].value as ReturnType<typeof workflow>
  expect(stageFlow.run).toHaveBeenCalledWith({ input: { product_id: "product", stage: "local", updated_by: "customer" } })
  expect(res.json).toHaveBeenCalledWith({ stage: { product_id: "product", stage: "local" } })
  const invalid = request({}, { body: { stage: "unknown" } })
  await expect(setStage(invalid.req, response())).rejects.toThrow("Etapa inválida")
})
