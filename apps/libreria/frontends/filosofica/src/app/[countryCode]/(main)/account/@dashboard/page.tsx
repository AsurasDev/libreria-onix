import { storeName } from "@lib/store-brand"
import { Metadata } from "next"
import { retrieveCustomer, listCustomerAddresses } from "@lib/data/customer"
import { listOrders } from "@lib/data/orders"
import { AccountOverview } from "@modules/literaria/templates/account/AccountOverview"

export const metadata: Metadata = {
  title: "Mi cuenta",
  description: `Resumen de tu actividad en ${storeName}.`,
}

export default async function OverviewPage() {
  const customer = await retrieveCustomer().catch(() => null)

  // Expired or revoked session: the account layout shows sign-in instead (no 404).
  if (!customer) return null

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
