import { lineDelivery } from "@modules/literaria/lib/line-delivery"
import { cartBookPath } from "@modules/literaria/lib/book-url"
import Link from "next/link"
import { HttpTypes } from "@medusajs/types"
import DiscountCode from "@modules/checkout/components/discount-code"
import CartTotals from "@modules/common/components/cart-totals"
import { convertToLocale } from "@lib/util/money"

export default function CheckoutSummary({ cart }: { cart: HttpTypes.StoreCart }) {
  const count = cart.items?.reduce((n,item) => n + item.quantity,0) || 0
  return <aside className="checkout-summary" aria-label="Resumen del pedido">
    <div className="checkout-summary__heading"><div><p className="checkout-kicker">Lo que te llevas</p><h2>Tu bolsa<span>.</span></h2></div><span className="checkout-summary__count">{count} {count === 1 ? "libro" : "libros"}</span></div>
    <ul className="checkout-books">{cart.items?.map(item => <li key={item.id}>
      {item.thumbnail ? <img src={item.thumbnail} alt={`Portada de ${item.product_title || item.title}`} width={52} height={76} /> : <span className="checkout-book-placeholder" aria-hidden="true">L.</span>}
      <div><Link href={cartBookPath(item)}>{item.product_title || item.title}</Link><span>Cantidad: {item.quantity}</span><span>{lineDelivery(item, cart.shipping_address?.city)}</span></div>
      <strong>{convertToLocale({ amount: item.total ?? item.unit_price * item.quantity, currency_code: cart.currency_code })}</strong>
    </li>)}</ul>
    {!count && <p className="checkout-empty">Tu bolsa está vacía. <Link href="/coleccion/todos">Encuentra tu próxima lectura →</Link></p>}
    <div className="checkout-summary__totals"><CartTotals totals={cart} /></div>
    {!cart.shipping_methods?.length && <p className="checkout-summary__note">El costo de envío se confirma al elegir la entrega.</p>}
    <div className="checkout-summary__discount"><DiscountCode cart={cart} /></div>
    <Link href="/bolsa" className="checkout-summary__edit">Editar mi bolsa ↗</Link>
    <p className="checkout-summary__note">Precios en pesos colombianos · Envíos en Colombia</p>
  </aside>
}
