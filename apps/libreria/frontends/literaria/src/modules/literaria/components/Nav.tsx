"use client"

import { storeName } from "@lib/store-brand"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { useWishlist } from "../lib/wishlist-store"

type Props = {
  cartCount: number
  onSearch: (opener: HTMLElement) => void
}

const Nav = ({ cartCount, onSearch }: Props) => {
  const [menuOpen, setMenuOpen] = useState(false)
  const pathname = usePathname()
  const [menuPath, setMenuPath] = useState(pathname)
  // The SSR button does nothing until React has hydrated and attached its
  // handlers: keep it disabled until then instead of silently dropping taps.
  const [interactive, setInteractive] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const { signedIn, state, customerName } = useWishlist()
  const savedCount = state.saved.size

  // Narrow screens: Autores and Editoriales live in a disclosure menu.
  // Close it only on a real route change. A mount effect closing it would run
  // after the hydration commit and could revert a tap made in between.
  if (menuPath !== pathname) {
    setMenuPath(pathname)
    setMenuOpen(false)
  }
  useEffect(() => setInteractive(true), [])
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      setMenuOpen(false)
      menuButtonRef.current?.focus()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [menuOpen])

  return (
    <nav className="nav" aria-label="Principal">
      <Link href={`/`} className="nav__brand" data-cursor="Inicio">
        {storeName}<span>.</span>
      </Link>
      <div
        className={`nav__links${menuOpen ? " is-open" : ""}`}
        id="nav-links"
      >
        <Link href={`/coleccion/todos`} className="nav__link--mobile">Catálogo</Link>
        <Link href={`/autor`}>Autores</Link>
        <Link href={`/editorial`}>Editoriales</Link>
        <Link
          href={signedIn ? "/account/saved" : "/account"}
          className="nav__saved"
          aria-label={signedIn ? `Guardados, ${savedCount} ${savedCount === 1 ? "libro" : "libros"}` : "Guardados"}
          data-cursor="Guardados"
        >
          <span aria-hidden="true">♡ Guardados</span>
          {/* Without a session there is no list yet: a "0" would read as an empty one. */}
          {signedIn && <span className="nav__saved-count" aria-hidden="true">{savedCount}</span>}
        </Link>
        <button
          type="button"
          className="nav__search nav__search--desktop"
          onClick={(e) => onSearch(e.currentTarget)}
          aria-label="Buscar"
          aria-haspopup="dialog"
          data-cursor="Buscar"
        >
          <span aria-hidden="true">⌕</span>
          <span className="nav__search-label">Buscar</span>
        </button>
      </div>
      <div className="nav__actions">
        <button
          type="button"
          className="nav__search nav__search--mobile"
          onClick={(e) => onSearch(e.currentTarget)}
          aria-label="Buscar"
          aria-haspopup="dialog"
          data-cursor="Buscar"
        >
          <span aria-hidden="true">⌕</span>
          <span className="nav__search-label">Buscar</span>
        </button>
        <Link
          href={`/account`}
          className="nav__account"
          data-cursor="Tu cuenta"
          aria-label={signedIn && customerName ? `Tu cuenta, ${customerName}` : undefined}
        >
          {signedIn && customerName ? customerName : "Cuenta"}
        </Link>
        <Link
          href={`/bolsa`}
          className="nav__cart"
          aria-label={`Ver bolsa, ${cartCount} ${cartCount === 1 ? "artículo" : "artículos"}`}
          data-cursor="Ver bolsa"
        >
          <span aria-hidden="true">Bolsa</span>
          <span className="count" aria-hidden="true">{cartCount}</span>
        </Link>
        <button
          type="button"
          ref={menuButtonRef}
          className="nav__menu"
          aria-expanded={menuOpen}
          aria-controls="nav-links"
          disabled={!interactive}
          onClick={() => setMenuOpen((value) => !value)}
        >
          {menuOpen ? "Cerrar" : "Menú"}
        </button>
      </div>
    </nav>
  )
}

export default Nav
