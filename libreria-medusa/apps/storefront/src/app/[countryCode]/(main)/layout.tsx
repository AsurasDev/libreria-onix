import { Metadata } from "next"

import { retrieveCart } from "@lib/data/cart"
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
  const cart = await retrieveCart()
  const cartCount =
    cart?.items?.reduce((sum, item) => sum + (item.quantity ?? 0), 0) ?? 0

  return (
    <Shell
      cartCount={cartCount}
    >
      {props.children}
      <Footer />
    </Shell>
  )
}
