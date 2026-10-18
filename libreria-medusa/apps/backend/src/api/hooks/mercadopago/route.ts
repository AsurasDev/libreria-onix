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
  } catch {
    res.status(400).json({ message: "No se pudo verificar o procesar la notificación de pago." })
  }
}
