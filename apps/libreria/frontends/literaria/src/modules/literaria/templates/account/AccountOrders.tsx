import Link from "next/link"
import { HttpTypes } from "@medusajs/types"
import { OrderCard } from "./OrderCard"

interface AccountOrdersProps {
  orders: HttpTypes.StoreOrder[]
  countryCode: string
}

export function AccountOrders({ orders, countryCode: _countryCode }: AccountOrdersProps) {
  if (!orders.length) {
    return (
      <div className="account-empty">
        <p>Aún no tienes pedidos.</p>
        <Link href={`/`}>Ir a la librería →</Link>
      </div>
    )
  }

  return (
    <div className="account-orders">
      {orders.map((order) => (
        <OrderCard key={order.id} order={order} />
      ))}
    </div>
  )
}
