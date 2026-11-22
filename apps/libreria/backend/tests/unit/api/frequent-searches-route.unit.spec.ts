import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { GET, POST } from "../../../src/api/store/frequent-searches/route"

function response() {
  const res = { setHeader: jest.fn(), json: jest.fn(), status: jest.fn().mockReturnThis() }
  return res as unknown as MedusaResponse & typeof res
}

test("frequent searches rank the bounded thirty-day aggregate", async () => {
  const builder = {
    select: jest.fn().mockReturnThis(), count: jest.fn().mockReturnThis(), where: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(), orderBy: jest.fn().mockReturnThis(),
    limit: jest.fn().mockResolvedValue([{ term: "borges", count: "4" }]),
  }
  const db = Object.assign(jest.fn(() => builder), { raw: jest.fn((sql: string) => sql) })
  const req = { scope: { resolve: (key: string) => key === ContainerRegistrationKeys.PG_CONNECTION ? db : undefined } } as unknown as MedusaRequest
  const res = response()
  await GET(req, res)
  expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "public, max-age=30")
  expect(res.json).toHaveBeenCalledWith({ searches: [{ term: "borges", count: 4 }], window_days: 30 })
})

function postRequest(overrides: Record<string, unknown> = {}) {
  const countBuilder = { where: jest.fn().mockReturnThis(), count: jest.fn().mockReturnThis(),
    first: jest.fn().mockResolvedValue({ count: 2 }) }
  const insertBuilder = { insert: jest.fn().mockReturnThis(), onConflict: jest.fn().mockReturnThis(),
    ignore: jest.fn().mockReturnThis(), returning: jest.fn().mockResolvedValue([{ id: "vote" }]) }
  const tx = Object.assign(jest.fn().mockReturnValueOnce(countBuilder).mockReturnValueOnce(insertBuilder), { raw: jest.fn() })
  const cleanup = { where: jest.fn().mockReturnThis(), delete: jest.fn().mockResolvedValue(1) }
  const db = Object.assign(jest.fn(() => cleanup), {
    raw: jest.fn((sql: string) => sql),
    transaction: jest.fn(async (callback: (value: unknown) => Promise<unknown>) => callback(tx)),
  })
  const req = { headers: { "x-search-insights-secret": "secret" },
    body: { term: "  Bórges  ", visitor: "12345678-1234-1234-1234-123456789abc" },
    scope: { resolve: (key: string) => key === ContainerRegistrationKeys.PG_CONNECTION ? db : undefined },
    ...overrides } as unknown as MedusaRequest
  return { req, db, tx, countBuilder, insertBuilder, cleanup }
}

test("authorized validated searches are deduplicated, rate limited and expired", async () => {
  process.env.SEARCH_INSIGHTS_SECRET = "secret"
  const sample = postRequest()
  const res = response()
  await POST(sample.req, res)
  expect(sample.tx.raw).toHaveBeenCalledWith("select pg_advisory_xact_lock(hashtext(?))", [expect.any(String)])
  expect(sample.insertBuilder.insert).toHaveBeenCalledWith(expect.objectContaining({ term: "borges", id: expect.any(String) }))
  expect(sample.cleanup.delete).toHaveBeenCalled()
  expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store")
  expect(res.json).toHaveBeenCalledWith({ counted: true })

  const rateLimited = postRequest()
  rateLimited.countBuilder.first.mockResolvedValue({ count: 20 })
  const limited = response()
  await POST(rateLimited.req, limited)
  expect(limited.json).toHaveBeenCalledWith({ counted: false })
  delete process.env.SEARCH_INSIGHTS_SECRET
})

test("search votes reject unauthorized and malformed inputs before database access", async () => {
  process.env.SEARCH_INSIGHTS_SECRET = "secret"
  const unauthorized = postRequest({ headers: { "x-search-insights-secret": "wrong" } })
  const forbidden = response()
  await POST(unauthorized.req, forbidden)
  expect(forbidden.status).toHaveBeenCalledWith(403)
  expect(unauthorized.db).not.toHaveBeenCalled()
  const malformed = postRequest({ body: { term: "ab", visitor: "not-a-uuid" } })
  const bad = response()
  await POST(malformed.req, bad)
  expect(bad.status).toHaveBeenCalledWith(400)
  expect(malformed.db).not.toHaveBeenCalled()
  delete process.env.SEARCH_INSIGHTS_SECRET
})
