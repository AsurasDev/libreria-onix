import { permanentRedirect } from "next/navigation"

/** The old wishlist page now lives in the account, as «Guardados». */
export default function WishlistPage() {
  permanentRedirect("/account/saved")
}
