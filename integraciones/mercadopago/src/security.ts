import { createHmac, timingSafeEqual } from "node:crypto"

export function digest(secret: string, value: string): string {
  return createHmac("sha256", secret).update(value).digest("hex")
}
export function equalHex(actual: string, expected: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(actual) || !/^[a-f0-9]{64}$/i.test(expected)) return false
  return timingSafeEqual(Uint8Array.from(Buffer.from(actual, "hex")), Uint8Array.from(Buffer.from(expected, "hex")))
}
/** Mercado Pago's manifest uses the URL data.id, x-request-id, and ts verbatim. */
export function verifyWebhookSignature(
  secret: string, id: string, headers: Record<string, unknown>
): boolean {
  const signature = headers["x-signature"]
  const requestId = headers["x-request-id"]
  if (typeof signature !== "string" || typeof requestId !== "string" || !requestId || !id) return false
  const parts = signature.split(",").map(part => part.trim().split("="))
  if (parts.filter(([key]) => key === "ts").length !== 1 || parts.filter(([key]) => key === "v1").length !== 1) return false
  const ts = parts.find(([key]) => key === "ts")?.[1]
  const hash = parts.find(([key]) => key === "v1")?.[1]
  if (!ts || !/^\d+$/.test(ts) || !hash) return false
  return equalHex(hash, digest(secret, `id:${id.toLowerCase()};request-id:${requestId};ts:${ts};`))
}
