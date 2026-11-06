export class MercadoPagoApiError extends Error {
  constructor(readonly status: number) {
    super(`Mercado Pago API returned HTTP ${status}`)
  }
}
/** Fixed official origin; never logs tokens, payer details, or provider response bodies. */
export class MercadoPagoClient {
  constructor(private readonly token: string) {}
  async request<T = Record<string, unknown>>(path: string, method = "GET", body?: unknown, key?: string): Promise<T> {
    const response = await fetch(`https://api.mercadopago.com${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
        ...(key ? { "X-Idempotency-Key": key } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) throw new MercadoPagoApiError(response.status)
    return await response.json() as T
  }
}
