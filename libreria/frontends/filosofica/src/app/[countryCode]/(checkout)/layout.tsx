import { storeName } from "@lib/store-brand"
import Link from "next/link"

export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  return <div className="page-checkout checkout-editorial">
    <header className="checkout-masthead">
      <Link href="/bolsa" className="checkout-topbar__back" data-testid="back-to-cart-link">← Volver a la bolsa</Link>
      <Link href="/" className="checkout-topbar__brand" data-testid="store-link">{storeName}<span>.</span></Link>
      <span className="checkout-masthead__note">Libros que se quedan contigo</span>
    </header>
    <div data-testid="checkout-container">{children}</div>
    <footer className="checkout-footer"><span>{storeName} · Bogotá, Colombia</span><Link href="/">Seguir explorando la librería ↗</Link></footer>
  </div>
}
