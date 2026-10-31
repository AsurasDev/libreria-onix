import { defineLink } from "@medusajs/framework/utils"
import WishlistModule from "../modules/wishlist"
import CoreModule from "@medusajs/medusa/product"
export default defineLink(
  { linkable: WishlistModule.linkable.bookImportStage.id, field: "product_id" },
  CoreModule.linkable.product,
  { readOnly: true }
)
