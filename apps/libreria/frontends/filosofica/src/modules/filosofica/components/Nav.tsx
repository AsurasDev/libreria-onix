import Link from "next/link"

type Props = {
  /** null: page without bag data (standalone 404); the count is not shown. */
  cartCount: number | null
  /** First name of the signed-in reader; null shows the generic "Cuenta". */
  accountName?: string | null
}

/** Account label: the reader's first name when there is a session. */
export const accountLabel = (name?: string | null) => {
  const trimmed = (name ?? "").trim()
  return trimmed || "Cuenta"
}

export const bagLabel = (count: number) =>
  `Ver bolsa, ${count} ${count === 1 ? "artículo" : "artículos"}`

/**
 * Filosófica top navigation (docs/design/filosofica/shared.jsx, Nav): only the
 * logo, the account and the bag. Search, authors, publishers and saved books
 * live in the home category bar; ⌘K still opens the search overlay.
 */
const Nav = ({ cartCount, accountName = null }: Props) => {
  const label = accountLabel(accountName)
  return (
    <nav className="nav fi fi-nav" aria-label="Principal">
      <Link href="/" className="nav__brand" aria-label="Filosófica, inicio" data-cursor="Inicio">
        <span className="nav__brand-blk" aria-hidden="true">filosófica.</span>
      </Link>
      <div className="nav__actions">
        <Link
          href="/account"
          className="nav__account"
          aria-label={label === "Cuenta" ? "Cuenta" : `Cuenta de ${label}`}
          data-cursor="Tu cuenta"
        >
          {label}
        </Link>
        <Link
          href="/bolsa"
          className="nav__cart"
          aria-label={cartCount === null ? "Ver bolsa" : bagLabel(cartCount)}
          data-cursor="Ver bolsa"
        >
          <span aria-hidden="true">Bolsa</span>
          {cartCount === null ? null : (
            <span className="count" aria-hidden="true">{cartCount}</span>
          )}
        </Link>
      </div>
    </nav>
  )
}

export default Nav
