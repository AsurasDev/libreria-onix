import { isSnapshotEvent, snapshotEventGroup, withSnapshotEvents } from "../../../../src/workflows/inventory-book/snapshot-events"

const traceId = "cce5abcd-1234-4123-8abc-123456789abc"

test("only a native snapshot event group claims reconciliation ownership", () => {
  expect(isSnapshotEvent({ eventGroupId: snapshotEventGroup(traceId) })).toBe(true)
  for (const metadata of [undefined, {}, { eventGroupId: null }, { eventGroupId: 7 },
    { eventGroupId: "erpnext-snapshot-v1:" }, { eventGroupId: "other:" + traceId },
    { eventGroupId: "erpnext-snapshot-v1:arbitrary" }, { eventGroupId: snapshotEventGroup(traceId) + "extra" }]) {
    expect(isSnapshotEvent(metadata)).toBe(false)
  }
})

test("releases all native events after reconciliation before returning its result", async () => {
  const order: string[] = []
  const releaseGroupedEvents = jest.fn(async () => { order.push("released") })
  const result = await withSnapshotEvents({ releaseGroupedEvents } as never, traceId, async context => {
    expect(context).toEqual({ eventGroupId: snapshotEventGroup(traceId) })
    order.push("reconciled")
    return { variantId: "variant" }
  })
  expect(result).toEqual({ variantId: "variant" })
  expect(order).toEqual(["reconciled", "released"])
  expect(releaseGroupedEvents).toHaveBeenCalledWith(snapshotEventGroup(traceId))
})

test("a failed reconciliation releases native events and propagates the failure", async () => {
  const failure = new Error("snapshot failed")
  const releaseGroupedEvents = jest.fn().mockResolvedValue(undefined)
  await expect(withSnapshotEvents({ releaseGroupedEvents } as never, traceId, async () => { throw failure })).rejects.toBe(failure)
  expect(releaseGroupedEvents).toHaveBeenCalledTimes(1)
})

test("a failed event release prevents a successful acknowledgement", async () => {
  const failure = new Error("event bus unavailable")
  await expect(withSnapshotEvents({ releaseGroupedEvents: jest.fn().mockRejectedValue(failure) } as never,
    traceId, async () => "done")).rejects.toBe(failure)
})
