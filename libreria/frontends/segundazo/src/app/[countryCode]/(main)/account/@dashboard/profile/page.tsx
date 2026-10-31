import { Metadata } from "next"
import { notFound } from "next/navigation"
import { retrieveCustomer } from "@lib/data/customer"
import { AccountProfile } from "@modules/literaria/templates/account/AccountProfile"

export const metadata: Metadata = {
  title: "Mi perfil",
  description: "Actualiza tu información personal.",
}

export default async function ProfilePage() {
  const customer = await retrieveCustomer().catch(() => null)

  if (!customer) {
    notFound()
  }

  return <AccountProfile customer={customer} />
}
