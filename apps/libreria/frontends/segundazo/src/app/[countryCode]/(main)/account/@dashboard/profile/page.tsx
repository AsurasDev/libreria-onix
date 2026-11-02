import { Metadata } from "next"
import { retrieveCustomer } from "@lib/data/customer"
import { AccountProfile } from "@modules/literaria/templates/account/AccountProfile"

export const metadata: Metadata = {
  title: "Mi perfil",
  description: "Actualiza tu información personal.",
}

export default async function ProfilePage() {
  const customer = await retrieveCustomer().catch(() => null)

  // Expired or revoked session: the account layout shows sign-in instead (no 404).
  if (!customer) return null

  return <AccountProfile customer={customer} />
}
