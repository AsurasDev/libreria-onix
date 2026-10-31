import { Metadata } from "next"
import { notFound } from "next/navigation"
import { retrieveCustomer, listCustomerAddresses } from "@lib/data/customer"
import { AccountAddresses } from "@modules/literaria/templates/account/AccountAddresses"

export const metadata: Metadata = {
  title: "Mis direcciones",
  description: "Gestiona tus direcciones de envío.",
}

export default async function AddressesPage() {
  const customer = await retrieveCustomer().catch(() => null)

  if (!customer) {
    notFound()
  }

  const addresses = await listCustomerAddresses().catch(() => [])

  return <AccountAddresses addresses={addresses} />
}
