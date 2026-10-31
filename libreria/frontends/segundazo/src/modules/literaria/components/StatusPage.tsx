import { storeName } from "@lib/store-brand"
import Link from "next/link"
import type { ReactNode } from "react"
import Footer from "./Footer"

type Props = {
  /** Small label above the headline, e.g. "Error 404". */
  eyebrow: string
  title: string
  message: string
  /** Extra primary action (e.g. a retry button); catalog and search are always offered. */
  action?: ReactNode
  /**
   * Renders the brand bar and footer. Needed only where no Shell wraps the page
   * (root-level 404 and error boundaries).
   */
  standalone?: boolean
}

/** Editorial 404 / error screen shared by every boundary. */
const StatusPage = ({ eyebrow, title, message, action, standalone = false }: Props) => (
  <>
    {standalone ? (
      <nav className="nav" aria-label="Principal">
        <Link href="/" className="nav__brand">
          {storeName}<span>.</span>
        </Link>
        <div className="nav__actions">
          <Link href="/busqueda" className="nav__search">
            <span aria-hidden="true">⌕</span>
            <span className="nav__search-label">Buscar</span>
          </Link>
          <Link href="/bolsa" className="nav__cart">
            <span>Bolsa</span>
          </Link>
        </div>
      </nav>
    ) : null}
    <div className="page-busqueda status-page">
      <section className="bus-empty">
        <div className="section__label">{eyebrow}</div>
        <h1 className="bus-empty__big">
          <em>{title}</em>
          <span className="dot">.</span>
        </h1>
        <p className="bus-empty__copy">{message}</p>
        <div className="bus-empty__actions">
          {action}
          <Link
            className={`bus-empty__btn${action ? "" : " bus-empty__btn--primary"}`}
            href="/coleccion/todos"
          >
            Ver el catálogo
          </Link>
          <Link className="bus-empty__btn" href="/busqueda">
            Buscar un libro
          </Link>
          <Link className="bus-empty__btn" href="/">
            Volver al inicio
          </Link>
        </div>
      </section>
    </div>
    {standalone ? <Footer /> : null}
  </>
)

export default StatusPage
