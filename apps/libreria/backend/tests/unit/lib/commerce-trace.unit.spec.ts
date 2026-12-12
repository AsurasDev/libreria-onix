import { commerceTrace, traceBookSource } from "../../../src/workflows/inventory-book/commerce-trace"

function fixture() {
  const logger = { info: jest.fn() }
  const trace = commerceTrace(logger, { trace_id: "test-trace", isbn: "9788433980830" })
  const events = () => logger.info.mock.calls.map(([line]) => JSON.parse(line))
  return { logger, trace, events }
}

afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks() })

test("records correlated phases and returns the original result without another operation", async () => {
  const { trace, events } = fixture()
  const value = { private_body: "not logged" }
  const operation = jest.fn().mockResolvedValue(value)
  expect(await trace("snapshot.reconcile", operation)).toBe(value)
  expect(operation).toHaveBeenCalledTimes(1)
  expect(events().map(event => event.state)).toEqual(["started", "completed"])
  expect(events().every(event => event.trace_id === "test-trace" && event.phase === "snapshot.reconcile" && event.duration_ms >= 0)).toBe(true)
  expect(JSON.stringify(events())).not.toContain("private_body")
})

test("marks an unfinished operation and clears its timer after completion", async () => {
  jest.useFakeTimers()
  const { trace, events } = fixture()
  let finish!: (value: string) => void
  const pending = trace("source.akeneo", () => new Promise<string>(resolve => { finish = resolve }))
  jest.advanceTimersByTime(10_000)
  expect(events().map(event => event.state)).toEqual(["started", "pending"])
  finish("same result")
  expect(await pending).toBe("same result")
  expect(jest.getTimerCount()).toBe(0)
  jest.advanceTimersByTime(20_000)
  expect(events().map(event => event.state)).toEqual(["started", "pending", "completed"])
})

test.each([
  Object.assign(new TypeError("https://private.test?token=do-not-log"), { cause: { code: "ECONNRESET", message: "secret" } }),
  Object.assign(new Error("sensitive"), { code: "ETIMEDOUT" }),
  Object.assign(new Error("sensitive"), { name: "private-name", code: "secret\nvalue", cause: "sensitive" }),
  "secret string", null,
])("propagates the same failure and emits only safe type/code diagnostics", async error => {
  const { trace, events } = fixture()
  const operation = jest.fn().mockRejectedValue(error)
  await expect(trace("source.directus", operation)).rejects.toBe(error)
  expect(operation).toHaveBeenCalledTimes(1)
  const event = events()[1]
  expect(event.state).toBe("failed")
  expect(event.error_type).toBe(error instanceof TypeError ? "TypeError" : "Error")
  expect(event.error_code).toBe(error instanceof TypeError ? "ECONNRESET" : typeof error === "object" && error && "code" in error && error.code === "ETIMEDOUT" ? "ETIMEDOUT" : undefined)
  expect(JSON.stringify(events())).not.toMatch(/private|sensitive|secret|token/)
})

test("log sink failures cannot prevent or replace the business operation", async () => {
  const { logger, trace } = fixture()
  logger.info.mockImplementation(() => { throw new Error("log sink unavailable") })
  expect(await trace("snapshot.inventory_write", async () => 42)).toBe(42)
  const failure = new Error("original failure")
  await expect(trace("snapshot.inventory_write", async () => { throw failure })).rejects.toBe(failure)
})

test("source reads inherit a snapshot ID across awaits and have an independent ID outside it", async () => {
  const log = jest.spyOn(console, "info").mockImplementation(() => {})
  const { trace } = fixture()
  const isbn = "9788433980830"
  const operation = jest.fn().mockResolvedValue("unchanged")
  await trace("snapshot.reconcile", async () => {
    await Promise.resolve()
    expect(await traceBookSource("source.akeneo", isbn, operation)).toBe("unchanged")
  })
  await traceBookSource("source.directus", isbn, operation)
  expect(operation).toHaveBeenCalledTimes(2)
  const events = log.mock.calls.map(([line]) => JSON.parse(line))
  expect(events.slice(0, 2).every(event => event.trace_id === "test-trace" && event.isbn === isbn)).toBe(true)
  expect(events[2].trace_id).toMatch(/^[a-f0-9-]{36}$/)
  expect(events[2].trace_id).not.toBe("test-trace")
  expect(events[3].trace_id).toBe(events[2].trace_id)
})

test("unexpected identifiers cannot inject private values into diagnostic events", async () => {
  const log = { info: jest.fn() }
  await commerceTrace(log, { trace_id: "https://private.test?token=secret", isbn: "secret-isbn" })("snapshot.reconcile", async () => null)
  const event = JSON.parse(log.info.mock.calls[0][0])
  expect(event.trace_id).toBeUndefined()
  expect(event.isbn).toBeUndefined()
  expect(JSON.stringify(log.info.mock.calls)).not.toMatch(/private|secret|token/)
})
