import { defineLink } from "@medusajs/framework/utils"
import WishlistModule from "../modules/wishlist"
import CoreModule from "@medusajs/medusa/customer"
export default defineLink(
  { linkable: WishlistModule.linkable.wishlist.id, field: "customer_id" },
  CoreModule.linkable.customer,
  { readOnly: true }
)
