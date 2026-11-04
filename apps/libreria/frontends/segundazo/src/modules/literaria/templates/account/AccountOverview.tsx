import { HttpTypes } from "@medusajs/types"
import { OrderCard } from "./OrderCard"

interface AccountOverviewProps {
  customer: HttpTypes.StoreCustomer
  orders: HttpTypes.StoreOrder[]
  addressCount: number
}

export function AccountOverview({
  customer: _customer,
  orders,
  addressCount,
}: AccountOverviewProps) {
  const totalBooks = orders.reduce(
    (sum, o) =>
      sum + (o.items ?? []).reduce((s, item) => s + item.quantity, 0),
    0
  )
  const lastOrder = orders[0]

  return (
    <div className="account-overview">
      <div className="account-stats">
        <div className="account-stat">
          <span className="account-stat__num">{orders.length}</span>
          <span className="account-stat__label">Pedidos</span>
        </div>
        <div className="account-stat">
          <span className="account-stat__num">{totalBooks}</span>
          <span className="account-stat__label">Libros</span>
        </div>
        <div className="account-stat">
          <span className="account-stat__num">{addressCount}</span>
          <span className="account-stat__label">Direcciones</span>
        </div>
      </div>

      {lastOrder && (
        <div className="account-overview__last">
          <div className="account-overview__last-head">Último pedido</div>
          <OrderCard order={lastOrder} />
        </div>
      )}

      {!lastOrder && (
        <p className="account-overview__empty">
          Aún no has hecho ningún pedido.
        </p>
      )}
    </div>
  )
}
