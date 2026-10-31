import { model } from "@medusajs/framework/utils"
import { Wishlist } from "./wishlist"
export const WISHLIST_ITEM_TYPES = ["saved", "interest"] as const
export type WishlistItemType = (typeof WISHLIST_ITEM_TYPES)[number]
/** One row per book and purpose: "saved" is a private reading list, "interest" a demand signal for imports. */
export const WishlistItem = model.define("wishlist_item", {
  id: model.id().primaryKey(),
  product_id: model.text(),
  type: model.enum([...WISHLIST_ITEM_TYPES]),
  notify: model.boolean().default(true),
  notified_at: model.dateTime().nullable(),
  wishlist: model.belongsTo(() => Wishlist, { mappedBy: "items" }),
}).indexes([
  { name: "IDX_wishlist_item_product_type_unique", on: ["wishlist_id", "product_id", "type"], unique: true, where: "deleted_at IS NULL" },
  { name: "IDX_wishlist_item_product_type", on: ["product_id", "type"], where: "deleted_at IS NULL" },
])
