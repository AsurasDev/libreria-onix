import { ContainerRegistrationKeys, Modules, BigNumber, MedusaError } from "@medusajs/framework/utils"
import type { MedusaContainer, ProviderWebhookPayload, WebhookActionResult } from "@medusajs/framework/types"
import { processPaymentWorkflow } from "@medusajs/medusa/core-flows"

export const MERCADOPAGO_PROVIDER_ID = "pp_mercadopago_mercadopago"
export async function processMercadoPagoWebhook(scope: MedusaContainer, payload: ProviderWebhookPayload["payload"]) {
  const payment = scope.resolve(Modules.PAYMENT)
  const action = await payment.getWebhookActionAndData({ provider: "mercadopago_mercadopago", payload })
  if (action.action === "not_supported" || !action.data) return
  const session = await validateMercadoPagoAction(scope, action)
  if (!["captured", "authorized"].includes(action.action)) {
    if (!session.authorized_at) {
      const statuses = { pending: "pending", failed: "error", canceled: "canceled" } as const
      const status = statuses[action.action as keyof typeof statuses]
      if (status) await payment.updatePaymentSession({ id: session.id, amount: session.amount, currency_code: session.currency_code, data: session.data, status })
    }
    return
  }
  await processPaymentWorkflow(scope).run({ input: action })
}
export async function validateMercadoPagoAction(scope: MedusaContainer, action: WebhookActionResult) {
  const session = await scope.resolve(Modules.PAYMENT).retrievePaymentSession(action.data!.session_id)
  if (session.provider_id !== MERCADOPAGO_PROVIDER_ID || session.currency_code !== "cop"
      || new BigNumber(session.amount).numeric !== new BigNumber(action.data!.amount).numeric) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "El pago no coincide con la sesión vigente.")
  }
  return session
}
export async function ownedMercadoPagoSession(scope: MedusaContainer, sessionId: string, customerId: string) {
  const session = await scope.resolve(Modules.PAYMENT).retrievePaymentSession(sessionId)
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: links } = await query.graph({ entity: "cart_payment_collection", fields: ["cart_id"], filters: { payment_collection_id: session.payment_collection_id } })
  if (!links[0]?.cart_id) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "El pago debe estar asociado a una bolsa.")
  const { data: carts } = await query.graph({ entity: "cart", fields: ["id", "customer_id"], filters: { id: links[0].cart_id } })
  if (session.provider_id !== MERCADOPAGO_PROVIDER_ID || carts[0]?.customer_id !== customerId) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "El pago debe estar asociado a tu cuenta.")
  }
  return { session, cart: carts[0] }
}
