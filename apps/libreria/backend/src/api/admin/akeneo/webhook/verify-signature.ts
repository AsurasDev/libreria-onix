import crypto from "crypto"

// Verifica la firma HMAC-SHA256 del webhook de Akeneo (contracts/akeneo-webhook.md
// § Autenticación). AKENEO_WEBHOOK_SECRET se lee de variables de entorno (Constitución § X).

export function verifyAkeneoWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined
): boolean {
  const secret = process.env.AKENEO_WEBHOOK_SECRET
  if (!secret || !signatureHeader || !/^[a-f0-9]{64}$/i.test(signatureHeader)) {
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
