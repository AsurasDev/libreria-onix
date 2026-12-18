import crypto from "crypto"

const SIGNATURE = /^[a-f0-9]{64}$/i

// Verifica la firma HMAC-SHA256 del emisor histórico.

export function verifyAkeneoWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined
): boolean {
  const secret = process.env.AKENEO_WEBHOOK_SECRET
  if (!secret || signatureHeader?.length !== 64 || !SIGNATURE.test(signatureHeader)) {
    return false
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex")

  const expectedBuffer = Buffer.from(expected, "hex")
  const receivedBuffer = Buffer.from(signatureHeader, "hex")

  if (expectedBuffer.length !== receivedBuffer.length) {
    return false
  }

  return crypto.timingSafeEqual(expectedBuffer, receivedBuffer)
}

export function verifyAkeneoMedusaIngestToken(authorization: unknown): boolean {
  const expectedToken = process.env.AKENEO_MEDUSA_INGEST_TOKEN
  if (!expectedToken || typeof authorization !== "string") return false

  const match = /^Bearer +([A-Za-z0-9._~+/-]+=*)$/i.exec(authorization)
  if (!match || match[0] !== authorization) return false

  const expected = crypto.createHash("sha256").update(expectedToken).digest()
  const received = crypto.createHash("sha256").update(match[1]).digest()
  return crypto.timingSafeEqual(expected, received)
}
