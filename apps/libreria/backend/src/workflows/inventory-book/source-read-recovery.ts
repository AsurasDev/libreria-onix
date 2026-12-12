import { traceBookSource, type CatalogSourcePhase } from "./commerce-trace"

const CONNECTION_ERRORS = new Set([
  "ETIMEDOUT", "ECONNRESET", "ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "EAI_AGAIN",
  "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET",
])

export function interruptedCatalogRead(error: unknown, depth = 0): boolean {
  if (!error || typeof error !== "object" || depth > 3) return false
  const details = error as { code?: unknown; cause?: unknown; errors?: unknown }
  if (typeof details.code === "string" && CONNECTION_ERRORS.has(details.code)) return true
  if (interruptedCatalogRead(details.cause, depth + 1)) return true
  return Array.isArray(details.errors) && details.errors.some(value => interruptedCatalogRead(value, depth + 1))
}

/** Only catalog reads and their authentication: never snapshots or business writes.
 * HTTP rejection, invalid metadata and cancellation keep their original failure.
 */
export async function recoverCatalogRead<T>(phase: CatalogSourcePhase, isbn: string, operation: () => Promise<T>): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    if (!interruptedCatalogRead(error)) throw error
  }
  await new Promise(resolve => setTimeout(resolve, 100))
  // A second failure propagates unchanged; there is no unbounded retry loop.
  return traceBookSource(`${phase}.retry`, isbn, operation)
}
