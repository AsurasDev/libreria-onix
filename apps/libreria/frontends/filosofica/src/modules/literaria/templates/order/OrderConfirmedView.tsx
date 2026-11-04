import Link from "next/link"
import { HttpTypes } from "@medusajs/types"

interface OrderConfirmedViewProps {
  order: HttpTypes.StoreOrder
  countryCode: string
}

export function OrderConfirmedView({
  order,
  countryCode: _countryCode,
}: OrderConfirmedViewProps) {
  return (
    <section className="bag__success">
      <div className="bag__success-mark">✓</div>
      <h2>
        Listo. Tu pedido <em>está en camino</em>.
      </h2>
      <p>
        Te enviamos la confirmación a{" "}
        <strong>{order.email}</strong>. En breve recibirás el
        número de guía.
      </p>
      <div className="order-id">N° de pedido: #{order.display_id}</div>
      <Link href={`/`} className="cta">
        Volver a la librería →
      </Link>
      <Link href={`/account`}>Seguir mi pedido</Link>
    </section>
  )
}
