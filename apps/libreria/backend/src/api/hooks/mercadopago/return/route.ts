import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { MERCADOPAGO_PROVIDER_ID } from "../../../../lib/mercadopago"
import { storePaymentReturn } from "../../../../lib/store-payment-return"
import { singleBookstore } from "../../../../lib/bookstore"
export const AUTHENTICATE = false

/** Browser return only: payment approval still comes from the verified webhook. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store")
  const id = req.query.session_id
  if (typeof id !== "string" || !/^payses_[a-zA-Z0-9]+$/.test(id)) {
    res.status(400).json({ message: "Referencia de pago inválida." }); return
  }
  try {
    const session = await req.scope.resolve(Modules.PAYMENT).retrievePaymentSession(id)
    if (session.provider_id !== MERCADOPAGO_PROVIDER_ID) throw new Error("Proveedor inválido")
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const [{ data: collections }, { data: stores }] = await Promise.all([
      query.graph({ entity: "payment_collection", fields: ["cart.sales_channel_id"], filters: { id: session.payment_collection_id } }),
      query.graph({ entity: "store", fields: ["default_sales_channel_id"], filters: {} }),
    ])
    const channelId = collections[0]?.cart?.sales_channel_id
    if (!channelId || !stores[0]?.default_sales_channel_id) throw new Error("Canal desconocido")
    // A dedicated backend has one channel, its default, returning to its own storefront.
    const destination = storePaymentReturn(singleBookstore()
      ? { sessionId: id, channelId, literariaChannelId: stores[0].default_sales_channel_id, literariaUrl: process.env.STOREFRONT_URL }
      : { sessionId: id, channelId,
        literariaChannelId: stores[0].default_sales_channel_id,
        segundazoChannelId: process.env.SEGUNDAZO_SALES_CHANNEL_ID,
        filosoficaChannelId: process.env.FILOSOFICA_SALES_CHANNEL_ID,
        filosoficaUrl: process.env.FILOSOFICA_STOREFRONT_URL,
        literariaUrl: process.env.LITERARIA_STOREFRONT_URL,
        segundazoUrl: process.env.SEGUNDAZO_STOREFRONT_URL,
      })
    res.redirect(302, destination)
  } catch {
    res.status(404).json({ message: "No se pudo recuperar el retorno de esta compra." })
  }
}
