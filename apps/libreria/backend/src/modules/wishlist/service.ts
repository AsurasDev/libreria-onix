import { MedusaService } from "@medusajs/framework/utils"
import { Wishlist } from "./models/wishlist"
import { WishlistItem } from "./models/wishlist-item"
import { BookImportStage } from "./models/book-import-stage"
export default class WishlistModuleService extends MedusaService({ Wishlist, WishlistItem, BookImportStage }) {}
