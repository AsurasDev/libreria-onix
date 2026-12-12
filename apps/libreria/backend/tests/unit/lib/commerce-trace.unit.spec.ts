import { commerceTrace } from "../../../src/workflows/inventory-book/commerce-trace"

function fixture() {
  const logger = { info: jest.fn() }
  const trace = commerceTrace(logger, { trace_id: "test-trace", inventory_item_id: "test-item", isbn: "9788433980830" })
  const events = () => logger.info.mock.calls.map(([line]) => JSON.parse(line))
  return { logger, trace, events }
}

afterEach(() => { jest.useRealTimers() })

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
  const pending = trace("reconcile.akeneo", () => new Promise<string>(resolve => { finish = resolve }))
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
  await expect(trace("reconcile.directus", operation)).rejects.toBe(error)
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
