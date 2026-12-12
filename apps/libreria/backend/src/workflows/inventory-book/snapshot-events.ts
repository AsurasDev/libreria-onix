import type { IEventBusModuleService } from "@medusajs/framework/types"

const PREFIX = "erpnext-snapshot-v1:"

/** Tags only the events emitted by this snapshot, never the inventory item.
 * Reservations, local stock and later manual edits retain their normal events.
 */
export function snapshotEventGroup(traceId: string): string {
  return PREFIX + traceId
}

export function isSnapshotEvent(metadata?: Record<string, unknown>): boolean {
  return typeof metadata?.eventGroupId === "string" &&
    /^erpnext-snapshot-v1:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(metadata.eventGroupId)
}

/** Native grouping keeps every event for other subscribers. Always release,
 * including failed snapshots; the durable ERP cursor will retry unacknowledged work.
 */
export async function withSnapshotEvents<T>(
  events: IEventBusModuleService, traceId: string,
  operation: (context: { eventGroupId: string }) => Promise<T>,
): Promise<T> {
  const context = { eventGroupId: snapshotEventGroup(traceId) }
  try {
    return await operation(context)
  } finally {
    await events.releaseGroupedEvents(context.eventGroupId)
  }
}
