// Reintento con backoff corto para resolver referencias no sincronizadas (FR-011):
// si un producto llega antes que la categoría/autor que referencia, se reintenta hasta
// que la referencia exista, sin superar el límite de latencia de 1 minuto de FR-004.

const MAX_WAIT_MS = 60_000
const POLL_INTERVAL_MS = 5_000

export class DependencyTimeoutError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "DependencyTimeoutError"
  }
}

export async function retryUntilDependencyResolved<T>(
  resolveDependency: () => Promise<T | null>,
  description: string
): Promise<T> {
  const startedAt = Date.now()

  while (Date.now() - startedAt < MAX_WAIT_MS) {
    const resolved = await resolveDependency()
    if (resolved) {
      return resolved
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
  }

  throw new DependencyTimeoutError(
    `Timed out after ${MAX_WAIT_MS}ms waiting for dependency: ${description}`
  )
}
