import { storeName } from "@lib/store-brand"
import { Metadata } from "next"
import { notFound } from "next/navigation"
import { listOrders } from "@lib/data/orders"
import { retrieveCustomer } from "@lib/data/customer"
import { AccountOrders } from "@modules/literaria/templates/account/AccountOrders"

export const metadata: Metadata = {
  title: "Mis pedidos",
  description: `Historial de pedidos en ${storeName}.`,
}

export default async function OrdersPage(props: {
  params: Promise<{ countryCode: string }>
}) {
  if (!await retrieveCustomer()) return null
  const { countryCode } = await props.params
  const orders = await listOrders().catch(() => null)

  if (!orders) {
    notFound()
  }

  return <AccountOrders orders={orders} countryCode={countryCode} />
}
