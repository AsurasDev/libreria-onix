import { storeName } from "@lib/store-brand"
import { retrieveCart } from "@lib/data/cart"
import { retrieveCustomer } from "@lib/data/customer"
import PaymentWrapper from "@modules/checkout/components/payment-wrapper"
import CheckoutForm from "@modules/checkout/templates/checkout-form"
import CheckoutSummary from "@modules/checkout/templates/checkout-summary"
import { Metadata } from "next"
import CheckoutProgress from "@modules/checkout/components/checkout-progress"
import { notFound, redirect } from "next/navigation"

export const metadata: Metadata = {
  title: "Finalizar compra",
}

export default async function Checkout(props: {
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode: _countryCode } = await props.params
  const customer = await retrieveCustomer()
  if (!customer?.has_account) redirect("/account?next=checkout")
  const cart = await retrieveCart()

  if (!cart) {
    return notFound()
  }

  return (
    <div className="checkout-content">
      <header className="checkout-intro">
        <p className="checkout-kicker">Tu pedido / {storeName}</p>
        <h1>Tu próxima <em>lectura.</em></h1>
        <p>Un último paso antes de abrir otro mundo. Revisa tus datos y elige cómo recibir tus libros.</p>
      </header>
      <CheckoutProgress cart={cart} />
      <div className="checkout-columns">
        <PaymentWrapper cart={cart}>
          <CheckoutForm cart={cart} customer={customer} />
        </PaymentWrapper>
        <CheckoutSummary cart={cart} />
      </div>
    </div>
  )
}
