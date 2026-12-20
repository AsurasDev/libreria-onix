import Link from "next/link"
import type { ReactNode } from "react"
import Nav from "@modules/filosofica/components/Nav"
import Footer from "./Footer"

type Props = {
  /** Small label above the headline, e.g. "Error 404". */
  eyebrow: string
  /** A string renders in italics; a node keeps its own emphasis («Esta página <em>no</em> existe»). */
  title: ReactNode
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
    {/* Sin Shell no hay datos de la bolsa: la misma cabecera, sin contador. */}
    {standalone ? <Nav cartCount={null} /> : null}
    <div className="page-busqueda status-page">
      <section className="bus-empty">
        <div className="section__label">{eyebrow}</div>
        <h1 className="bus-empty__big">
          {typeof title === "string" ? <em>{title}</em> : title}
          <span className="dot">.</span>
        </h1>
        <p className="bus-empty__copy">{message}</p>
        <div className="bus-empty__actions">
          {action}
          <Link
            className={`bus-empty__btn${action ? "" : " bus-empty__btn--primary"}`}
            href="/"
          >
            Volver al inicio →
          </Link>
          <Link className="bus-empty__btn" href="/coleccion/todos">
            Ver el catálogo
          </Link>
          <Link className="bus-empty__btn" href="/busqueda">
            Buscar un libro
          </Link>
        </div>
      </section>
    </div>
    {standalone ? <Footer /> : null}
  </>
)

export default StatusPage
