import { retrieveOrder } from "@lib/data/orders"
import { OrderConfirmedView } from "@modules/literaria/templates/order/OrderConfirmedView"
import { Metadata } from "next"
import { notFound } from "next/navigation"

type Props = {
  params: Promise<{ id: string; countryCode: string }>
}

export const metadata: Metadata = {
  title: "Pedido confirmado",
  description: "Tu compra fue exitosa",
}

export default async function OrderConfirmedPage(props: Props) {
  const params = await props.params
  const order = await retrieveOrder(params.id).catch(() => null)

  if (!order) {
    return notFound()
  }

  return <OrderConfirmedView order={order} countryCode={params.countryCode} />
}
