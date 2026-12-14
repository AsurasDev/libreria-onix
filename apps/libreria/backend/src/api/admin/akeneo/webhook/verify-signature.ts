import crypto from "crypto"

const SIGNATURE = /^[a-f0-9]{64}$/i
const MAX_CLOCK_SKEW_SECONDS = 300

// Verifica la firma HMAC-SHA256 del webhook de Akeneo (contracts/akeneo-webhook.md
// § Autenticación). AKENEO_WEBHOOK_SECRET se lee de variables de entorno (Constitución § X).

export function verifyAkeneoWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined
): boolean {
  const secret = process.env.AKENEO_WEBHOOK_SECRET
  if (!secret || !signatureHeader || !SIGNATURE.test(signatureHeader)) {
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

export function verifyNativeAkeneoWebhookSignature(
  body: Buffer,
  signature: unknown,
  timestamp: unknown,
  now = Date.now()
): boolean {
  const secret = process.env.AKENEO_NATIVE_WEBHOOK_SECRET
  if (!secret || typeof signature !== "string" || !SIGNATURE.test(signature) ||
      typeof timestamp !== "string" || !/^\d{1,12}$/.test(timestamp)) {
    return false
  }
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > MAX_CLOCK_SKEW_SECONDS) {
    return false
  }

  const expected = crypto.createHmac("sha256", secret).update(`${timestamp}.`).update(body).digest()
  return crypto.timingSafeEqual(expected, Buffer.from(signature, "hex"))
}
