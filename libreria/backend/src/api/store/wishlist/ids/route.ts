import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import WishlistModuleService from "../../../../modules/wishlist/service"
import { WISHLIST_MODULE } from "../../../../modules/wishlist"
import { requestChannel } from "../../../../lib/wishlist"

/** Hydrates the storefront's saved/interest state in one call. */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const service: WishlistModuleService = req.scope.resolve(WISHLIST_MODULE)
  const [wishlist] = await service.listWishlists({ customer_id: req.auth_context.actor_id, sales_channel_id: requestChannel(req) })
  const items = wishlist ? await service.listWishlistItems({ wishlist_id: wishlist.id }, { take: 1000, order: { created_at: "DESC" } }) : []
  res.setHeader("Cache-Control", "private, no-store")
  res.json({
    saved: items.filter(item => item.type === "saved").map(item => item.product_id),
    interest: items.filter(item => item.type === "interest").map(item => ({ product_id: item.product_id, notify: item.notify })),
  })
}
