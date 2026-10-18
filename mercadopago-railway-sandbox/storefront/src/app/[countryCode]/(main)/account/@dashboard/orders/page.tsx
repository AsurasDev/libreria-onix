import { Metadata } from "next"
import { notFound } from "next/navigation"
import { listOrders } from "@lib/data/orders"
import { AccountOrders } from "@modules/literaria/templates/account/AccountOrders"

export const metadata: Metadata = {
  title: "Mis pedidos",
  description: "Historial de pedidos en Literaria.",
}

export default async function OrdersPage(props: {
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params
  const orders = await listOrders().catch(() => null)

  if (!orders) {
    notFound()
  }

  return <AccountOrders orders={orders} countryCode={countryCode} />
}
