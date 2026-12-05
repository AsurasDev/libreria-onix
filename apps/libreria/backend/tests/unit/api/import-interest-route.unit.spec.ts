import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { GET } from "../../../src/api/admin/import-interest/route"

function chain() {
  const builder: Record<string, jest.Mock> = {}
  for (const method of ["join", "whereNull", "where", "select", "countDistinct", "max", "groupBy", "union",
    "leftJoin", "select", "orderByRaw", "limit", "as"]) builder[method] = jest.fn().mockReturnValue(builder)
  return builder
}

function fixture(stage?: string) {
  const interest = chain()
  const products = chain()
  const final = chain()
  final.modify = jest.fn((callback: (builder: unknown) => void) => { callback(final); return final })
  final.offset = jest.fn().mockResolvedValue([{ product_id: "product", stage: "camino", stage_updated_at: "now",
    interested_customers: "3", with_notify: "2", pending_notify: "1", latest_interest: "today" },
    { product_id: "missing" }])
  const db = Object.assign(jest.fn((table: string) => table.startsWith("wishlist_item as") ? interest : products), {
    raw: jest.fn((sql: string) => sql), from: jest.fn(() => final),
  })
  const query = { graph: jest.fn().mockResolvedValue({ data: [{ id: "product", title: "Book",
    metadata: { isbn: "9788433980830", erpnext_supply_origin: "celesa" },
    sales_channels: [{ id: "channel", name: "Colombia" }] }] }) }
  const req = { query: stage === undefined ? {} : { stage }, scope: { resolve: (key: string) =>
    key === ContainerRegistrationKeys.PG_CONNECTION ? db : query } } as unknown as MedusaRequest
  const res = { setHeader: jest.fn(), json: jest.fn() } as unknown as MedusaResponse & { setHeader: jest.Mock; json: jest.Mock }
  return { req, res, db, interest, products, final, query }
}

test("admin interest report aggregates demand, stages, notifications and store identity", async () => {
  const sample = fixture("camino")
  await GET(sample.req, sample.res)
  expect(sample.final.where).toHaveBeenCalledWith("s.stage", "camino")
  expect(sample.query.graph).toHaveBeenCalledWith(expect.objectContaining({ filters: { id: ["product", "missing"] } }))
  expect(sample.res.setHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store")
  expect(sample.res.json).toHaveBeenCalledWith({ rows: [
    expect.objectContaining({ product_id: "product", interested_customers: 3, with_notify: 2, pending_notify: 1,
      product: { id: "product", title: "Book", isbn: "9788433980830", supply_origin: "celesa",
        sales_channels: [{ id: "channel", name: "Colombia" }] } }),
    expect.objectContaining({ product_id: "missing", stage: null, interested_customers: 0, product: null }),
  ], offset: 0, limit: 100 })
})

test("admin interest report supports missing-stage filtering and rejects invalid input", async () => {
  const none = fixture("none")
  await GET(none.req, none.res)
  expect(none.final.whereNull).toHaveBeenCalledWith("s.stage")
  const invalidStage = fixture("unknown")
  await expect(GET(invalidStage.req, invalidStage.res)).rejects.toThrow("Etapa inválida")
  const invalidOffset = fixture()
  invalidOffset.req.query = { offset: "-1" }
  await expect(GET(invalidOffset.req, invalidOffset.res)).rejects.toThrow("Página inválida")
})
