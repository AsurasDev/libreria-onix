import type { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows"
import scheduledDrain, { config as jobConfig } from "../../../src/jobs/reconcile-akeneo-product-updates"
import signalDrain, { config as subscriberConfig } from "../../../src/subscribers/akeneo-product-update-queued"
import { fetchAkeneoBook } from "../../../src/workflows/inventory-book/sources"
import {
  AKENEO_PRODUCT_UPDATE_QUEUED,
  drainAkeneoProductUpdates,
  enqueueAkeneoProductUpdates,
  signalAkeneoProductUpdates,
} from "../../../src/workflows/akeneo-sync/product-update-inbox"

jest.mock("@medusajs/medusa/core-flows", () => ({ updateProductsWorkflow: jest.fn() }))
jest.mock("../../../src/workflows/inventory-book/sources", () => ({ fetchAkeneoBook: jest.fn() }))

const isbn = "9788410178229"
const otherIsbn = "9788410171015"
const resource = { isbn, enabled: true, title: isbn, subjects: ["QDTN"], genre: "Ensayo", collectionSlug: "ensayo", categories: [], salesTerritory: [] }
const environment = { ...process.env }

beforeEach(() => {
  jest.resetAllMocks()
  delete process.env.BOOKSTORE_ID
  delete process.env.AKENEO_NATIVE_WEBHOOK_SECRET
  delete process.env.AKENEO_MEDUSA_INGEST_TOKEN
})
afterEach(() => { process.env = { ...environment } })

function fixture(items: Array<{ id: string; sku: string; metadata?: Record<string, unknown> }> = []) {
  const write = jest.fn().mockResolvedValue(undefined)
  const source = jest.mocked(fetchAkeneoBook).mockResolvedValue(resource)
  jest.mocked(updateProductsWorkflow).mockReturnValue({ run: write } as never)
  const locking = { execute: jest.fn((_keys: string[], fn: () => Promise<unknown>) => fn()) }
  const query = { graph: jest.fn().mockResolvedValue({ data: items.map(item => ({
    sku: item.sku,
    product: { id: "product-" + item.id, metadata: { isbn, inventory_item_id: item.id, year: 2001 } },
    inventory_items: [{ inventory: { id: item.id } }],
  })) }) }
  const logger = { info: jest.fn(), warn: jest.fn() }
  const eventBus = { emit: jest.fn().mockResolvedValue(undefined) }
  const insertion = {
    insert: jest.fn().mockReturnThis(),
    onConflict: jest.fn().mockReturnThis(),
    ignore: jest.fn().mockReturnThis(),
    returning: jest.fn(),
    whereIn: jest.fn().mockReturnThis(),
    select: jest.fn(),
  }
  const settlement = jest.fn().mockResolvedValue(1)
  const cleanUp = jest.fn().mockResolvedValue(0)
  const where = jest.fn().mockImplementation((filter: {status: string; event_id?: string}) =>
    filter.event_id ? { update: settlement } : { where: () => ({ where: () => ({ update: cleanUp }) }) })
  const candidate = {
    select: jest.fn().mockReturnThis(),
    whereNull: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockImplementation((condition: (this: object) => void) => {
      condition.call(candidate)
      return candidate
    }),
    whereIn: jest.fn().mockReturnThis(),
    orWhere: jest.fn().mockImplementation((condition: (this: object) => void) => {
      condition.call(candidate)
      return candidate
    }),
    whereLike: jest.fn().mockReturnThis(),
    andWhereRaw: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockResolvedValue(items),
  }
  const claim = jest.fn().mockResolvedValue({ rows: [] })
  const raw = jest.fn().mockImplementation((sql: string, bindings: unknown[]) =>
    sql.includes("WITH claim_guard") ? claim(sql, bindings) : { sql, bindings })
  const hasTable = jest.fn().mockResolvedValue(true)
  const db = Object.assign(
    jest.fn((table: string) => table === "inventory_item" ? candidate : { where }),
    { raw, fn: { now: () => "database-clock" }, schema: { withSchema: () => ({ hasTable }) },
      transaction: (op: (trx: () => typeof insertion) => unknown) => op(() => insertion) },
  )
  const container = {
    resolve: (key: string) => ({
      [ContainerRegistrationKeys.PG_CONNECTION]: db, [ContainerRegistrationKeys.QUERY]: query,
      [ContainerRegistrationKeys.LOGGER]: logger, [Modules.EVENT_BUS]: eventBus, [Modules.LOCKING]: locking,
    })[key],
  } as unknown as MedusaContainer
  return { container, candidate, where, insertion, claim, settlement, cleanUp, write, source, locking, query, hasTable, logger, eventBus }
}

function work(eventId: string, attempts = 1, bookIsbn = isbn) {
  return { event_id: eventId, isbn: bookIsbn, attempts, lease_token: `lease-${eventId}` }
}

test("acceptance commits unique event identities, rejects invalid/ conflicting ISBNs and counts repeat delivery", async () => {
  const { container, insertion } = fixture()
  const batch = [{ eventId: "X", isbn }, { eventId: "x", isbn }, { eventId: "Y", isbn: otherIsbn }]
  insertion.returning.mockResolvedValueOnce([{ event_id: "x" }, { event_id: "y" }]).mockResolvedValue([])
  insertion.select.mockResolvedValue(batch.slice(1).map(({eventId, isbn}) => ({ event_id: eventId.toLowerCase(), isbn })))
  expect(await enqueueAkeneoProductUpdates(container, batch)).toEqual({ accepted: 2, duplicates: 1 })
  expect(await enqueueAkeneoProductUpdates(container, batch)).toEqual({ accepted: 0, duplicates: 3 })
  expect(insertion.onConflict).toHaveBeenCalledWith("event_id")
  expect(insertion.insert).toHaveBeenCalledWith([{ event_id: "x", isbn }, { event_id: "y", isbn: otherIsbn }])
  expect(await enqueueAkeneoProductUpdates(container, [])).toEqual({ accepted: 0, duplicates: 0 })
  await expect(enqueueAkeneoProductUpdates(container, [{ eventId: "bad event", isbn }])).rejects.toThrow("inválido")
  await expect(enqueueAkeneoProductUpdates(container, [{ eventId: "x", isbn: "978" }])).rejects.toThrow("inválido")
  await expect(enqueueAkeneoProductUpdates(container, [{ eventId: "x", isbn }, { eventId: "x", isbn: otherIsbn }])).rejects.toThrow("dos ISBN")
  await expect(enqueueAkeneoProductUpdates(container, [{ eventId: "x", isbn: otherIsbn }])).rejects.toThrow("otro ISBN")
})

test("claim and settlement reconcile exact canonical identities in all stores, with no replay from duplicate wakes", async () => {
  const { container, candidate, claim, locking, source, write, where, settlement } = fixture([
    { id: "literaria", sku: isbn },
    { id: "filosofica", sku: `filosofica-${isbn}`, metadata: { isbn, bookstore_id: "filosofica", book_condition: "new" } },
    { id: "used", sku: "segundazo-copy", metadata: { isbn, bookstore_id: "segundazo-libros", book_condition: "used" } },
    { id: "foreign", sku: "segundazo-foreign", metadata: { isbn: otherIsbn, bookstore_id: "segundazo-libros", book_condition: "used" } },
    { id: "malformed", sku: "segundazo-new", metadata: { isbn, bookstore_id: "segundazo-libros", book_condition: "new" } },
  ])
  claim.mockResolvedValueOnce({ rows: [work("first")] })
  expect(await Promise.all([drainAkeneoProductUpdates(container), drainAkeneoProductUpdates(container)])).toEqual([1, 1])
  expect(candidate.whereNull).toHaveBeenCalledWith("deleted_at")
  expect(candidate.whereIn).toHaveBeenCalledWith("sku", [isbn, `filosofica-${isbn}`])
  expect(candidate.andWhereRaw).toHaveBeenCalledWith(expect.stringContaining("metadata->>'isbn' = ?"),
    ["segundazo-libros", "used", isbn])
  expect(locking.execute).toHaveBeenCalledWith(["literaria", "filosofica", "used"], expect.any(Function), { timeout: 180 })
  expect(source).toHaveBeenCalledTimes(1)
  expect(source).toHaveBeenCalledWith(isbn, expect.any(Function))
  expect(write).toHaveBeenCalledWith({ input: { products: [
    { id: "product-literaria", metadata: { isbn, inventory_item_id: "literaria", year: 2001,
      subjects: ["QDTN"], genre: "Ensayo", collection_slug: "ensayo" } },
    { id: "product-filosofica", metadata: { isbn, inventory_item_id: "filosofica", year: 2001,
      subjects: ["QDTN"], genre: "Ensayo", collection_slug: "estetica" } },
    { id: "product-used", metadata: { isbn, inventory_item_id: "used", year: 2001,
      subjects: ["QDTN"], genre: "Ensayo", collection_slug: "ensayo" } },
  ] } })
  expect(locking.execute.mock.invocationCallOrder[0]).toBeLessThan(source.mock.invocationCallOrder[0])
  expect(claim.mock.calls[0][0]).toContain("FOR UPDATE OF inbox SKIP LOCKED")
  expect(claim.mock.calls[0][0]).toContain("inbox.lease_expires_at <= now()")
  expect(where).toHaveBeenCalledWith({ event_id: "first", lease_token: "lease-first", status: "running" })
  expect(settlement).toHaveBeenCalledWith(expect.objectContaining({ status: "applied", lease_token: null }))
})

test("claims do not create inventory and leave unmatched or invalid identities outside reconciliation", async () => {
  process.env.BOOKSTORE_ID = "literaria"
  const { container, claim, source, write, settlement } = fixture([
    { id: "excluded", sku: `filosofica-${isbn}`, metadata: { isbn, bookstore_id: "filosofica" } },
  ])
  claim.mockResolvedValueOnce({ rows: [work("absent")] }).mockResolvedValueOnce({ rows: [work("bad-isbn", 1, "978")] })
  expect(await drainAkeneoProductUpdates(container)).toBe(2)
  expect(source).not.toHaveBeenCalled()
  expect(write).not.toHaveBeenCalled()
  expect(settlement.mock.calls.map(([patch]) => patch.status)).toEqual(["no_inventory", "failed"])
})

test("retry only confirmed source reads, bound retries, and preserve distinct not-ready and failed states", async () => {
  const { container, cleanUp, claim, source, write, settlement, logger } = fixture([{ id: "inventory", sku: isbn }])
  cleanUp.mockResolvedValueOnce(1)
  claim.mockResolvedValueOnce({ rows: [work("retry", 3)] })
    .mockResolvedValueOnce({ rows: [work("limit", 5)] })
    .mockResolvedValueOnce({ rows: [work("business")] })
    .mockResolvedValueOnce({ rows: [work("error")] })
    .mockResolvedValueOnce({ rows: [work("unknown")] })
    .mockResolvedValueOnce({ rows: [work("lease-lost")] })
  const timeout = Object.assign(new Error("Private source text"), { code: "ETIMEDOUT" })
  source.mockRejectedValueOnce(timeout)
    .mockRejectedValueOnce(timeout)
    .mockResolvedValueOnce(null)
    .mockRejectedValueOnce(new Error("Private source text"))
  write.mockRejectedValueOnce(new Error("Private workflow text"))
  settlement.mockResolvedValueOnce(1).mockResolvedValueOnce(1).mockResolvedValueOnce(1)
    .mockResolvedValueOnce(1).mockResolvedValueOnce(1).mockResolvedValueOnce(0)
  expect(await drainAkeneoProductUpdates(container)).toBe(6)
  expect(settlement.mock.calls.map(([patch]) => patch.status)).toEqual(["pending", "failed", "not_ready", "failed", "failed", "applied"])
  expect(settlement.mock.calls[0][0].next_attempt_at.bindings).toEqual([120])
  expect(settlement.mock.calls[2][0].last_outcome).toBe("no_source")
  expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("akeneo_product_update_lease_exhausted"))
  expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("lease_lost"))
  expect(JSON.stringify(logger.warn.mock.calls)).not.toContain("Private source text")
  expect(JSON.stringify(logger.warn.mock.calls)).not.toContain("Private workflow text")
})

test("catalog metadata matches the exact linked product, retains manual Filosófica collection and repeated codes are a no-op", async () => {
  const sku = `filosofica-${isbn}`
  const { container, claim, query, source, write, settlement } = fixture([
    { id: "inventory", sku, metadata: { isbn, bookstore_id: "filosofica" } },
  ])
  claim.mockResolvedValueOnce({ rows: [work("unlinked")] })
    .mockResolvedValueOnce({ rows: [work("matched")] }).mockResolvedValueOnce({ rows: [work("repeat")] })
  query.graph.mockResolvedValueOnce({ data: [{ sku, product: { id: "unlinked" } }] })
    .mockResolvedValueOnce({ data: [{ sku, product: { id: "philosophy", metadata: { inventory_item_id: "inventory", collection_slug: "nuevos" } } }] })
    .mockResolvedValueOnce({ data: [{ sku, inventory_items: [{ inventory: { id: "inventory" } }],
      product: { id: "philosophy", metadata: { subjects: ["QDTN"], genre: "Ensayo", collection_slug: "nuevos" } } }] })
  expect(await drainAkeneoProductUpdates(container)).toBe(3)
  expect(source).toHaveBeenCalledTimes(2)
  expect(write).toHaveBeenCalledTimes(1)
  expect(write).toHaveBeenCalledWith({ input: { products: [
    { id: "philosophy", metadata: { inventory_item_id: "inventory", subjects: ["QDTN"], genre: "Ensayo", collection_slug: "nuevos" } },
  ] } })
  expect(settlement.mock.calls.map(([patch]) => patch.status)).toEqual(["no_product", "applied", "unchanged"])
})

test("only rate limits and server errors from Akeneo reads are retried", async () => {
  const { container, claim, source, write, settlement } = fixture([{ id: "inventory", sku: isbn }])
  for (const event of ["limited", "temporarily-down", "unauthorized"]) {
    claim.mockResolvedValueOnce({ rows: [work(event)] })
  }
  source.mockRejectedValueOnce(new Error("Akeneo producto respondió HTTP 429."))
    .mockRejectedValueOnce(new Error("Akeneo OAuth respondió HTTP 503."))
    .mockRejectedValueOnce(new Error("Akeneo OAuth respondió HTTP 401."))
  expect(await drainAkeneoProductUpdates(container)).toBe(3)
  expect(write).not.toHaveBeenCalled()
  expect(settlement.mock.calls.map(([patch]) => [patch.status, patch.last_outcome])).toEqual([
    ["pending", "retryable_source_read"], ["pending", "retryable_source_read"], ["failed", "reconcile_failed"],
  ])
})

test("one bounded deadline spans OAuth and product reads while preserving the caller's cancellation", async () => {
  const { container, claim, source, write, settlement } = fixture([{ id: "inventory", sku: isbn }])
  const deadline = new AbortController()
  const caller = new AbortController()
  const timeout = jest.spyOn(AbortSignal, "timeout").mockReturnValueOnce(deadline.signal)
  const requests: AbortSignal[] = []
  const network = jest.spyOn(global, "fetch").mockImplementation(async (_input, init) => {
    const signal = init?.signal
    if (!signal) throw new Error("Missing source deadline")
    requests.push(signal)
    if (requests.length === 1) return new Response("{}")
    return await new Promise<never>((_resolve, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason), { once: true }))
  })
  claim.mockResolvedValueOnce({ rows: [work("source-deadline")] })
  source.mockImplementationOnce(async (_isbn, scopedFetch) => {
    if (!scopedFetch) throw new Error("Missing source fetch")
    await scopedFetch("http://akeneo/api/oauth/v1/token", { signal: caller.signal })
    caller.abort()
    const product = scopedFetch(`http://akeneo/api/rest/v1/products/${isbn}`)
    deadline.abort(new DOMException("Akeneo read exceeded its budget", "TimeoutError"))
    await product
    return resource
  })
  try {
    expect(await drainAkeneoProductUpdates(container)).toBe(1)
    expect(timeout).toHaveBeenCalledWith(20_000)
    expect(requests).toHaveLength(2)
    expect(requests[0].reason).toBe(caller.signal.reason)
    expect(requests[1]).toBe(deadline.signal)
    expect(settlement).toHaveBeenCalledWith(expect.objectContaining({
      status: "pending", last_outcome: "retryable_source_read",
    }))
    expect(write).not.toHaveBeenCalled()
  } finally {
    network.mockRestore()
    timeout.mockRestore()
  }
})

test("lock acquisition retry leaves catalog reads and writes untouched", async () => {
  const { container, claim, locking, source, write, settlement } = fixture([{ id: "inventory", sku: isbn }])
  claim.mockResolvedValueOnce({ rows: [work("retry-lock")] })
  locking.execute.mockRejectedValueOnce(new Error("Could not acquire native lock"))
  expect(await drainAkeneoProductUpdates(container)).toBe(1)
  expect(source).not.toHaveBeenCalled()
  expect(write).not.toHaveBeenCalled()
  expect(settlement).toHaveBeenCalledWith(expect.objectContaining({ status: "pending", last_outcome: "retryable_lock" }))
})

test("subscriber and scheduled job provide independent wakeups; event-bus failure leaves cron fallback", async () => {
  const { container, eventBus, claim, settlement, logger, hasTable } = fixture()
  claim.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [work("already-persisted")] })
  expect(subscriberConfig.event).toBe(AKENEO_PRODUCT_UPDATE_QUEUED)
  expect(jobConfig.schedule).toBe("* * * * *")
  await signalDrain({ container, event: { name: AKENEO_PRODUCT_UPDATE_QUEUED, data: {} }, pluginOptions: {} })
  await scheduledDrain(container)
  expect(settlement).toHaveBeenCalledWith(expect.objectContaining({ status: "no_inventory" }))
  expect(claim).toHaveBeenCalledTimes(3)
  hasTable.mockResolvedValueOnce(false)
  await scheduledDrain(container)
  expect(hasTable).toHaveBeenCalledTimes(2)
  expect(claim).toHaveBeenCalledTimes(3)
  signalAkeneoProductUpdates(container)
  expect(eventBus.emit).toHaveBeenCalledWith({ name: AKENEO_PRODUCT_UPDATE_QUEUED, data: {} })
  eventBus.emit.mockRejectedValueOnce(new Error("async unavailable"))
  signalAkeneoProductUpdates(container)
  await Promise.resolve()
  eventBus.emit.mockImplementationOnce(() => { throw new Error("sync unavailable") })
  signalAkeneoProductUpdates(container)
  expect(logger.warn.mock.calls.every(([message]) => message.includes("job programado"))).toBe(true)
  expect(logger.warn).toHaveBeenCalledTimes(2)
})

test("a full batch wakes the consumer again after releasing its local guard", async () => {
  const { container, eventBus, claim } = fixture()
  for (let i = 0; i < 21; i += 1) claim.mockResolvedValueOnce({ rows: [work(`event-${i}`)] })
  let followUp: Promise<number> | undefined
  eventBus.emit.mockImplementationOnce(() => {
    followUp = drainAkeneoProductUpdates(container)
    return followUp
  })
  expect(await drainAkeneoProductUpdates(container)).toBe(20)
  expect(await followUp).toBe(1)
  expect(eventBus.emit).toHaveBeenCalledTimes(1)
})
