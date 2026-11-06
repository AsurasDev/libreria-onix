import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { removeWishlistItemWorkflow } from "../../../../workflows/remove-wishlist-item"
import { isWishlistItemType, productIdParam, requestChannel, setInterestNotify } from "../../../../lib/wishlist"

export async function DELETE(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const type = req.query.type
  if (!isWishlistItemType(type)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Indica la lista: saved o interest.")
  const { result } = await removeWishlistItemWorkflow(req.scope).run({ input: {
    customer_id: req.auth_context.actor_id, sales_channel_id: requestChannel(req), product_id: productIdParam(req.params.product_id), type,
  } })
  res.setHeader("Cache-Control", "private, no-store")
  res.json(result)
}

/** Only the interest list carries an e-mail notice. */
export async function PATCH(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const body = (req.body ?? {}) as { notify?: unknown; type?: unknown }
  if (typeof body.notify !== "boolean" || (body.type !== undefined && body.type !== "interest")) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Solo puedes cambiar el aviso de los libros que te interesan.")
  }
  const item = await setInterestNotify(req.scope, {
    customerId: req.auth_context.actor_id, channelId: requestChannel(req), productId: productIdParam(req.params.product_id), notify: body.notify,
  })
  res.setHeader("Cache-Control", "private, no-store")
  res.json({ item })
}
