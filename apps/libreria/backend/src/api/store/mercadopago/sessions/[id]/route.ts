import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { ownedMercadoPagoSession } from "../../../../../lib/mercadopago"
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { session, cart } = await ownedMercadoPagoSession(req.scope, req.params.id, req.auth_context.actor_id)
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: orders } = await query.graph({ entity: "order_cart", fields: ["order_id"], filters: { cart_id: cart.id } })
  res.setHeader("Cache-Control", "no-store")
  res.json({ cart_id: cart.id, status: session.status, order_id: orders[0]?.order_id || null, test_mode: session.data?.mode === "test" })
}
