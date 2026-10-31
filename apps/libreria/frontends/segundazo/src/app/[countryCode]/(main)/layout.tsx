import { Metadata } from "next"

import { retrieveCart } from "@lib/data/cart"
import { retrieveCustomer } from "@lib/data/customer"
import { getWishlistIds } from "@lib/data/wishlist"
import { getSiteURL } from "@lib/util/env"
import Shell from "@modules/literaria/components/Shell"
import Footer from "@modules/literaria/components/Footer"


export const metadata: Metadata = {
  metadataBase: new URL(getSiteURL()),
}

export default async function PageLayout(props: {
  children: React.ReactNode
  params: Promise<{ countryCode: string }>
}) {
  const [cart, customer] = await Promise.all([
    retrieveCart(),
    retrieveCustomer().catch(() => null),
  ])
  const cartCount =
    cart?.items?.reduce((sum, item) => sum + (item.quantity ?? 0), 0) ?? 0
  // Guest checkout customers have no account, so they have no lists either.
  const reader = customer && customer.has_account !== false ? customer : null
  const wishlistIds = reader ? await getWishlistIds() : null

  return (
    <Shell
      cartCount={cartCount}
      customer={reader ? { firstName: reader.first_name || null } : null}
      wishlistIds={wishlistIds}
    >
      {props.children}
      <Footer />
    </Shell>
  )
}
