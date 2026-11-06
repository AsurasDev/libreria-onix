import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

/** Recover only this authenticated customer's most recently used unfinished bag. */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { data: carts } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "cart", fields: ["id"],
    filters: { customer_id: req.auth_context.actor_id, completed_at: null, sales_channel_id: req.publishable_key_context?.sales_channel_ids ?? [] },
    pagination: { take: 1, order: { updated_at: "DESC" } },
  })
  res.setHeader("Cache-Control", "private, no-store")
  res.json({ cart_id: carts[0]?.id ?? null })
}
