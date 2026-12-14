import { createHmac } from "node:crypto"
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { POST, AUTHENTICATE } from "../../../src/api/admin/akeneo/webhook/route"
import { verifyAkeneoWebhookSignature } from "../../../src/api/admin/akeneo/webhook/verify-signature"
import { DependencyTimeoutError } from "../../../src/workflows/akeneo-sync/retry-until-dependency"
import { syncCategory, unpublishCategory } from "../../../src/workflows/akeneo-sync/sync-category"
import { unpublishProduct } from "../../../src/workflows/akeneo-sync/sync-product"
import { reconcileInventoryBookWorkflow } from "../../../src/workflows/inventory-book"
import { enqueueAkeneoProductUpdates, signalAkeneoProductUpdates } from "../../../src/workflows/akeneo-sync/product-update-inbox"

jest.mock("../../../src/workflows/akeneo-sync/sync-category", () => ({ syncCategory: jest.fn(), unpublishCategory: jest.fn() }))
jest.mock("../../../src/workflows/akeneo-sync/sync-product", () => ({ unpublishProduct: jest.fn() }))
jest.mock("../../../src/workflows/inventory-book", () => ({ reconcileInventoryBookWorkflow: jest.fn() }))
jest.mock("../../../src/workflows/akeneo-sync/product-update-inbox", () => ({
  enqueueAkeneoProductUpdates: jest.fn(), signalAkeneoProductUpdates: jest.fn(),
}))

const environment = { ...process.env }
beforeEach(() => {
  jest.resetAllMocks()
  process.env.AKENEO_WEBHOOK_SECRET = "qa-secret"
  process.env.AKENEO_NATIVE_WEBHOOK_SECRET = "qa-native-secret"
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

const isbn = "9788410178229"
const eventId = "3bb8b401-6107-4b20-8045-4f80a066af23"
const productUpdated = { event_id: eventId, action: "product.updated", data: { resource: { identifier: isbn } } }

function nativeFixture(body: string, timestamp = String(Math.floor(Date.now() / 1000))) {
  const state = fixture({})
  state.req.rawBody = Buffer.from(body)
  state.req.headers["x-akeneo-request-timestamp"] = timestamp
  state.req.headers["x-akeneo-request-signature"] = createHmac("sha256", "qa-native-secret")
    .update(timestamp + "." + body).digest("hex")
  return state
}

test("native Akeneo signed connectivity probe performs no writes", async () => {
  const state = nativeFixture("")
  delete state.req.rawBody
  await POST(state.req, state.res)
  expect(state.response.status).toHaveBeenCalledWith(200)
  expect(enqueueAkeneoProductUpdates).not.toHaveBeenCalled()
  expect(signalAkeneoProductUpdates).not.toHaveBeenCalled()
})

test("native Akeneo verifies the exact bytes and waits for persistence before acknowledging", async () => {
  const withoutIdentifier = {
    ...productUpdated, event_id: "dfcc61cd-54b3-4a3f-b5e6-c1c7f99025ff", data: { resource: { identifier: null } },
  }
  const state = nativeFixture(JSON.stringify({ events: [withoutIdentifier, productUpdated] }, null, 2))
  const receipt = { accepted: 1, duplicates: 0 }
  let persist!: (value: typeof receipt) => void
  jest.mocked(enqueueAkeneoProductUpdates).mockImplementation(() => new Promise(resolve => { persist = resolve }))

  const response = POST(state.req, state.res)
  expect(enqueueAkeneoProductUpdates).toHaveBeenCalledWith(state.req.scope, [{ eventId, isbn }])
  expect(state.response.status).not.toHaveBeenCalled()
  expect(signalAkeneoProductUpdates).not.toHaveBeenCalled()

  persist(receipt)
  await response
  expect(state.response.status).toHaveBeenCalledWith(202)
  expect(state.response.json).toHaveBeenCalledWith(receipt)
  expect(signalAkeneoProductUpdates).toHaveBeenCalledWith(state.req.scope)
})

test("native Akeneo rejects tampered or expired signatures even when the legacy header is valid", async () => {
  const body = JSON.stringify({ events: [productUpdated] })
  const expired = nativeFixture(body, String(Math.floor(Date.now() / 1000) - 301))
  const tampered = nativeFixture(body)
  tampered.req.rawBody = Buffer.from(body + " ")
  const missing = nativeFixture(body)
  delete missing.req.headers["x-akeneo-request-signature"]
  const differentSecret = nativeFixture(body)
  for (const invalid of [expired, tampered, missing]) {
    await POST(invalid.req, invalid.res)
    expect(invalid.response.status).toHaveBeenCalledWith(401)
  }
  delete process.env.AKENEO_NATIVE_WEBHOOK_SECRET
  await POST(differentSecret.req, differentSecret.res)
  expect(differentSecret.response.status).toHaveBeenCalledWith(401)
  expect(enqueueAkeneoProductUpdates).not.toHaveBeenCalled()
})

test("native events require a product identifier and ignore unrelated actions and non-book products", async () => {
  const missing = nativeFixture(JSON.stringify({ events: [{ ...productUpdated, data: { resource: {} } }] }))
  await POST(missing.req, missing.res)
  expect(missing.response.status).toHaveBeenCalledWith(422)

  const ignored = nativeFixture(JSON.stringify({ events: [
    { action: "product.deleted" },
    { ...productUpdated, data: { resource: { identifier: "catalog-item" } } },
  ] }))
  await POST(ignored.req, ignored.res)
  expect(ignored.response.status).toHaveBeenCalledWith(200)
  expect(enqueueAkeneoProductUpdates).not.toHaveBeenCalled()
})

test("native Akeneo returns 503 if the receipt cannot be stored", async () => {
  const state = nativeFixture(JSON.stringify({ events: [productUpdated] }))
  jest.mocked(enqueueAkeneoProductUpdates).mockRejectedValue(new Error("database unavailable"))
  await POST(state.req, state.res)
  expect(state.response.status).toHaveBeenCalledWith(503)
  expect(signalAkeneoProductUpdates).not.toHaveBeenCalled()
})
