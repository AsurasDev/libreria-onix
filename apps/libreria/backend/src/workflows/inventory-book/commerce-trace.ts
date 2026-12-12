import { performance } from "node:perf_hooks"

type Logger = { info(message: string): void }
type Context = { trace_id?: string; inventory_item_id?: string; isbn?: string }
type Phase = "snapshot.inventory_lookup" | "snapshot.inventory_write" | "snapshot.level_lookup" |
  "snapshot.level_write" | "snapshot.reconcile" | "snapshot.variant_policy" |
  "reconcile.execute" | "reconcile.placeholder" | "reconcile.akeneo" | "reconcile.directus"

/** Diagnostics never include exception messages, URLs, headers, bodies or credentials. */
function safeFailure(error: unknown) {
  const e = error && typeof error === "object" ? error as { name?: unknown; code?: unknown; cause?: unknown } : {}
  const cause = e.cause && typeof e.cause === "object" ? e.cause as { code?: unknown } : {}
  const name = typeof e.name === "string" && ["Error", "TypeError", "AbortError", "TimeoutError", "AggregateError"].includes(e.name) ? e.name : "Error"
  const code = [e.code, cause.code].find(value => typeof value === "string" && /^[A-Z][A-Z0-9_]{0,63}$/.test(value))
  return { error_type: name, ...(code ? { error_code: code } : {}) }
}

/** Observe an existing operation without retries, cancellation or a changed result. */
export function commerceTrace(logger: Logger, context: Context) {
  return async function trace<T>(phase: Phase, operation: () => Promise<T>): Promise<T> {
    const start = performance.now()
    const emit = (state: string, failure?: unknown) => {
      try {
        logger.info(JSON.stringify({ event: "commerce_phase", ...context, phase, state,
          duration_ms: Math.round(performance.now() - start),
          ...(state === "failed" ? safeFailure(failure) : {}),
        }))
      } catch { /* An unavailable log sink must not change the operation. */ }
    }
    emit("started")
    const pending = setTimeout(() => emit("pending"), 10_000)
    pending.unref()
    try {
      const result = await operation()
      emit("completed")
      return result
    } catch (error) {
      emit("failed", error)
      throw error
    } finally {
      clearTimeout(pending)
    }
  }
}
