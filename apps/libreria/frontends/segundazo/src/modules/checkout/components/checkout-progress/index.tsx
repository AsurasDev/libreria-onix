"use client"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import type { HttpTypes } from "@medusajs/types"

export default function CheckoutProgress({ cart }: { cart: HttpTypes.StoreCart }) {
  const step = useSearchParams().get("step") || "address"
  const address = Boolean(cart.email && cart.shipping_address?.address_1 && cart.shipping_address?.city)
  const delivery = address && Boolean(cart.shipping_methods?.length)
  const payment = delivery && Boolean(cart.payment_collection?.payment_sessions?.some(s => s.status === "pending" || s.status === "authorized"))
  const steps = [{ id: "address", label: "Tus datos", enabled: true }, { id: "delivery", label: "Entrega", enabled: address }, { id: "payment", label: "Pago", enabled: delivery }, { id: "review", label: "Revisión", enabled: payment }]
  return <nav className="checkout-progress" aria-label="Pasos de compra"><ol>{steps.map((s,i) => <li key={s.id} data-current={step === s.id}>
    {s.enabled || step === s.id ? <Link href={`/checkout?step=${s.id}`} aria-current={step === s.id ? "step" : undefined}><span>0{i+1}</span>{s.label}</Link> : <span className="checkout-progress__pending" aria-disabled="true"><span>0{i+1}</span>{s.label}</span>}
  </li>)}</ol></nav>
}
