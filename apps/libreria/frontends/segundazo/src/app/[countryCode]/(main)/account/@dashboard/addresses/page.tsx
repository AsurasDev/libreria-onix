import { Metadata } from "next"
import { retrieveCustomer, listCustomerAddresses } from "@lib/data/customer"
import { AccountAddresses } from "@modules/literaria/templates/account/AccountAddresses"

export const metadata: Metadata = {
  title: "Mis direcciones",
  description: "Gestiona tus direcciones de envío.",
}

export default async function AddressesPage() {
  const customer = await retrieveCustomer().catch(() => null)

  // Expired or revoked session: the account layout shows sign-in instead (no 404).
  if (!customer) return null

  const addresses = await listCustomerAddresses().catch(() => [])

  return <AccountAddresses addresses={addresses} />
}
