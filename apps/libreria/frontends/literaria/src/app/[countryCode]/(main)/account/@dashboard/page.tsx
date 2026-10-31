import { storeName } from "@lib/store-brand"
import { Metadata } from "next"
import { notFound } from "next/navigation"
import { retrieveCustomer, listCustomerAddresses } from "@lib/data/customer"
import { listOrders } from "@lib/data/orders"
import { AccountOverview } from "@modules/literaria/templates/account/AccountOverview"

export const metadata: Metadata = {
  title: "Mi cuenta",
  description: `Resumen de tu actividad en ${storeName}.`,
}

export default async function OverviewPage() {
  const customer = await retrieveCustomer().catch(() => null)

  if (!customer) {
    notFound()
  }

  const [orders, addresses] = await Promise.all([
    listOrders().catch(() => [] as Awaited<ReturnType<typeof listOrders>>),
    listCustomerAddresses().catch(() => []),
  ])

  return (
    <AccountOverview
      customer={customer}
      orders={orders ?? []}
      addressCount={addresses.length}
    />
  )
}
