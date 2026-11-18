import { createHmac } from "node:crypto"
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { POST, AUTHENTICATE } from "../../../src/api/admin/akeneo/webhook/route"
import { verifyAkeneoWebhookSignature } from "../../../src/api/admin/akeneo/webhook/verify-signature"
import { DependencyTimeoutError } from "../../../src/workflows/akeneo-sync/retry-until-dependency"
import { syncCategory, unpublishCategory } from "../../../src/workflows/akeneo-sync/sync-category"
import { unpublishProduct } from "../../../src/workflows/akeneo-sync/sync-product"
import { reconcileInventoryBookWorkflow } from "../../../src/workflows/inventory-book"

jest.mock("../../../src/workflows/akeneo-sync/sync-category", () => ({ syncCategory: jest.fn(), unpublishCategory: jest.fn() }))
jest.mock("../../../src/workflows/akeneo-sync/sync-product", () => ({ unpublishProduct: jest.fn() }))
jest.mock("../../../src/workflows/inventory-book", () => ({ reconcileInventoryBookWorkflow: jest.fn() }))

const environment = { ...process.env }
beforeEach(() => {
  jest.resetAllMocks()
  process.env.AKENEO_WEBHOOK_SECRET = "qa-secret"
})
afterEach(() => { process.env = { ...environment } })

function fixture(body: unknown) {
  const run = jest.fn().mockResolvedValue({ result: {} })
  jest.mocked(reconcileInventoryBookWorkflow).mockReturnValue({ run } as never)
  const listInventoryItems = jest.fn().mockResolvedValue([])
  const logger = { warn: jest.fn(), error: jest.fn() }
  const scope = { resolve: (key: string) => key === Modules.INVENTORY ? { listInventoryItems }
    : key === ContainerRegistrationKeys.LOGGER ? logger : undefined }
  const req = { body, headers: { "x-akeneo-webhook-signature": createHmac("sha256", "qa-secret").update(JSON.stringify(body)).digest("hex") }, scope } as unknown as MedusaRequest
  const response = { status: jest.fn().mockReturnThis(), json: jest.fn() }
  return { req, res: response as unknown as MedusaResponse, response, logger, listInventoryItems, run }
}

test("HMAC validation refuses missing credentials, truncated signatures and valid hex with an invalid suffix", () => {
  const body = '{"events":[]}'
  const signature = createHmac("sha256", "qa-secret").update(body).digest("hex")
  expect(verifyAkeneoWebhookSignature(body, signature)).toBe(true)
  expect(verifyAkeneoWebhookSignature(body, signature.toUpperCase())).toBe(true)
  for (const invalid of [undefined, "", "00", "z".repeat(64), signature + "zz", signature + " ", signature.slice(2)]) {
    expect(verifyAkeneoWebhookSignature(body, invalid)).toBe(false)
  }
  expect(verifyAkeneoWebhookSignature(body + " ", signature)).toBe(false)
  delete process.env.AKENEO_WEBHOOK_SECRET
  expect(verifyAkeneoWebhookSignature(body, signature)).toBe(false)
})

test("webhook authentication precedes all event processing and empty batches are rejected", async () => {
  expect(AUTHENTICATE).toBe(false)
  const state = fixture({ events: [] })
  state.req.headers["x-akeneo-webhook-signature"] = "invalid"
  await POST(state.req, state.res)
  expect(state.response.status).toHaveBeenCalledWith(401)
  expect(state.listInventoryItems).not.toHaveBeenCalled()
  for (const body of [{}, { events: [] }, { events: "not-an-array" }]) {
    const invalid = fixture(body)
    await POST(invalid.req, invalid.res)
    expect(invalid.response.status).toHaveBeenCalledWith(422)
  }
})

test("product updates paginate native inventory and reconcile only matching ISBN identities", async () => {
  const state = fixture({ events: [{ event_id: "update", event_type: "product.updated", data: { resource: { identifier: "978" } } }] })
  const first = Array.from({ length: 500 }, (_, i) => ({ id: String(i), sku: "other" }))
  first[0] = { id: "matching-sku", sku: "978" }
  state.listInventoryItems.mockResolvedValueOnce(first).mockResolvedValueOnce([
    { id: "matching-metadata", sku: "local", metadata: { isbn: "978" } },
  ])
  await POST(state.req, state.res)
  expect(state.run.mock.calls.map(call => call[0].input.inventoryItemId)).toEqual(["matching-sku", "matching-metadata"])
  expect(state.listInventoryItems).toHaveBeenLastCalledWith({}, { take: 500, skip: 500 })
  expect(state.response.status).toHaveBeenCalledWith(200)
})

test("all supported event families dispatch independently and preserve order", async () => {
  const kinds = ["product.created", "product.removed", "category.created", "category.updated", "category.removed",
    "reference_entity_record.created", "reference_entity_record.updated", "reference_entity_record.removed"]
  const state = fixture({ events: kinds.map((event_type, i) => ({ event_id: String(i), event_type, data: { resource: { identifier: "978", code: "fiction" } } })) })
  await POST(state.req, state.res)
  expect(unpublishProduct).toHaveBeenCalledWith(state.req.scope, "978")
  expect(syncCategory).toHaveBeenCalledTimes(2)
  expect(unpublishCategory).toHaveBeenCalledWith(state.req.scope, "fiction")
  expect(state.response.json.mock.calls[0][0].outcomes.map((row: { event_id: string }) => row.event_id)).toEqual(kinds.map((_, i) => String(i)))
})

test("a failed event does not prevent later events and dependency timeouts remain retryable", async () => {
  for (const [error, status, outcome] of [[new Error("category failure"), 422, "failed"],
    [new DependencyTimeoutError("wait"), 207, "retrying"], ["not-an-error", 422, "failed"]] as const) {
    jest.mocked(syncCategory).mockRejectedValueOnce(error)
    const state = fixture({ events: [
      { event_id: "first", event_type: "category.created", data: { resource: {} } },
      { event_id: "second", event_type: "product.removed", data: { resource: { identifier: "978" } } },
    ] })
    await POST(state.req, state.res)
    expect(state.response.status).toHaveBeenCalledWith(status)
    expect(state.response.json.mock.calls[0][0].outcomes.map((row: { status: string }) => row.status)).toEqual([outcome, "applied"])
  }
  const unsupported = fixture({ events: [{ event_id: "bad", event_type: "unknown", data: {} }] })
  await POST(unsupported.req, unsupported.res)
  expect(unsupported.response.status).toHaveBeenCalledWith(422)
})
