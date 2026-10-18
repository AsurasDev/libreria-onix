"use client"
import { useEffect, useState } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import Link from "next/link"
export default function MercadoPagoReturn() {
  const params = useSearchParams()
  const router = useRouter()
  const session = params.get("session_id")
  const [message, setMessage] = useState("Estamos verificando tu pago con Mercado Pago…")
  useEffect(() => {
    if (!session || !/^payses_[a-zA-Z0-9]+$/.test(session)) { setMessage("No encontramos la referencia de tu pago."); return }
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    let attempts = 0
    const check = async () => {
      try {
        const response = await fetch(`/api/mercadopago/status?session_id=${encodeURIComponent(session)}`, { cache: "no-store" })
        const result = await response.json()
        if (stopped) return
        if (!response.ok) { setMessage(result.message); return }
        if (result.order_id && /^order_[a-zA-Z0-9]+$/.test(result.order_id)) { window.location.replace(`/order/${result.order_id}/confirmed`); return }
        if (["error", "canceled"].includes(result.status)) { setMessage("El pago no fue aprobado. Puedes volver a la compra e intentarlo de nuevo."); return }
        setMessage("Tu pago sigue pendiente de confirmación. No vuelvas a pagar; puedes revisar tus pedidos más tarde.")
        if (++attempts < 20) timer = setTimeout(check, 3000)
      } catch { if (!stopped) setMessage("No pudimos consultar el pago. Revisa tus pedidos antes de volver a pagar.") }
    }
    check()
    return () => { stopped = true; clearTimeout(timer) }
  }, [session, router])
  return <div className="checkout-content"><h1>Tu pago</h1><p role="status">{message}</p>
    <p><Link href="/account/orders">Ver mis pedidos</Link></p>
    <p><Link href="/checkout?step=payment">Volver a la compra</Link></p>
  </div>
}
