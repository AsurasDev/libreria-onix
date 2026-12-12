import { recoverCatalogRead } from "../../../../src/workflows/inventory-book/source-read-recovery"

const isbn = "9788433980830"
const networkError = (code: string) => Object.assign(new TypeError("fetch failed"), { cause: { code } })

test("a healthy read returns the same authoritative object once", async () => {
  const value = { title: "Controlled source", complete: false }
  const operation = jest.fn().mockResolvedValue(value)
  expect(await recoverCatalogRead("source.directus", isbn, operation)).toBe(value)
  expect(operation).toHaveBeenCalledTimes(1)
})

test.each(["ETIMEDOUT", "ECONNRESET", "ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET"])(
  "one interrupted connection (%s) can recover from a fresh read", async code => {
    const value = { complete: false }
    const operation = jest.fn().mockRejectedValueOnce(networkError(code)).mockResolvedValueOnce(value)
    expect(await recoverCatalogRead("source.directus", isbn, operation)).toBe(value)
    expect(operation).toHaveBeenCalledTimes(2)
  },
)

test("aggregate connection errors recover but a second failure is propagated unchanged", async () => {
  const first = Object.assign(new TypeError("fetch failed"), {
    cause: { errors: [null, { code: "OTHER" }, { cause: { code: "ETIMEDOUT" } }] },
  })
  const last = networkError("ECONNRESET")
  const operation = jest.fn().mockRejectedValueOnce(first).mockRejectedValue(last)
  await expect(recoverCatalogRead("source.akeneo", isbn, operation)).rejects.toBe(last)
  expect(operation).toHaveBeenCalledTimes(2)
})

test.each([
  new Error("HTTP 401"), new Error("HTTP 403"), new Error("HTTP 404"), new Error("HTTP 422"),
  new Error("HTTP 429"), new Error("HTTP 500"), new SyntaxError("invalid source JSON"),
  Object.assign(new Error("cancelled"), { code: "ABORT_ERR" }),
  Object.assign(new TypeError("invalid configuration"), { code: "ERR_INVALID_URL" }),
  null, "unexpected failure", { cause: 3 },
])("rejection, cancellation, invalid data and unknown failures never gain retries", async error => {
  const operation = jest.fn().mockRejectedValue(error)
  await expect(recoverCatalogRead("source.directus", isbn, operation)).rejects.toBe(error)
  expect(operation).toHaveBeenCalledTimes(1)
})

test("a cyclic cause is bounded and does not hide the original failure", async () => {
  const error: { cause?: unknown } = {}
  error.cause = error
  const operation = jest.fn().mockRejectedValue(error)
  await expect(recoverCatalogRead("source.directus", isbn, operation)).rejects.toBe(error)
  expect(operation).toHaveBeenCalledTimes(1)
})
