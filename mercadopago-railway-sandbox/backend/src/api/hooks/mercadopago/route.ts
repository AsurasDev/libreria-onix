import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { processMercadoPagoWebhook } from "../../../lib/mercadopago"
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = req.body as { data?: { id?: string | number } }
  if (req.query["data.id"] !== undefined && String(req.query["data.id"]) !== String(body.data?.id)) {
    res.status(400).json({ message: "La referencia de notificación no coincide." }); return
  }
  try {
    await processMercadoPagoWebhook(req.scope, { data: req.body as Record<string, unknown>, rawData: req.rawBody, headers: req.headers })
    res.sendStatus(200)
  } catch (error) {
    console.warn("MP_SANDBOX_WEBHOOK_REJECTED", JSON.stringify({ reason: error instanceof Error ? error.message : "unknown", application_id: (req.body as any)?.application_id, live_mode: (req.body as any)?.live_mode, signature_present: typeof req.headers["x-signature"] === "string", request_id_present: typeof req.headers["x-request-id"] === "string" }))
    res.status(400).json({ message: "No se pudo verificar o procesar la notificación de pago." })
  }
}
