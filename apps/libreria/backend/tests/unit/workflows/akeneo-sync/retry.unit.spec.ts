import { DependencyTimeoutError, retryUntilDependencyResolved } from "../../../../src/workflows/akeneo-sync/retry-until-dependency"

beforeEach(() => { jest.useFakeTimers() })
afterEach(() => { jest.useRealTimers() })

test("an available dependency returns immediately without polling", async () => {
  const resolve = jest.fn().mockResolvedValue({ id: "category" })
  await expect(retryUntilDependencyResolved(resolve, "category")).resolves.toEqual({ id: "category" })
  expect(resolve).toHaveBeenCalledTimes(1)
  expect(jest.getTimerCount()).toBe(0)
})

test("an out-of-order dependency is retried at five-second intervals", async () => {
  const resolve = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValue({ id: "category" })
  const result = retryUntilDependencyResolved(resolve, "category")
  await jest.advanceTimersByTimeAsync(10_000)
  await expect(result).resolves.toEqual({ id: "category" })
  expect(resolve).toHaveBeenCalledTimes(3)
})

test("waiting is bounded to one minute and transport errors are not silently retried", async () => {
  const resolve = jest.fn().mockResolvedValue(null)
  const result = expect(retryUntilDependencyResolved(resolve, "missing category")).rejects.toBeInstanceOf(DependencyTimeoutError)
  await jest.advanceTimersByTimeAsync(60_000)
  await result
  expect(resolve).toHaveBeenCalledTimes(12)
  const failed = jest.fn().mockRejectedValue(new Error("database unavailable"))
  await expect(retryUntilDependencyResolved(failed, "category")).rejects.toThrow("database unavailable")
  expect(failed).toHaveBeenCalledTimes(1)
})
