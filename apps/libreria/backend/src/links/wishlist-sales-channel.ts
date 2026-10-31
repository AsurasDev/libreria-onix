import { defineLink } from "@medusajs/framework/utils"
import WishlistModule from "../modules/wishlist"
import CoreModule from "@medusajs/medusa/sales-channel"
export default defineLink(
  { linkable: WishlistModule.linkable.wishlist.id, field: "sales_channel_id" },
  CoreModule.linkable.salesChannel,
  { readOnly: true }
)
