"use client"

import Link from "next/link"
import { Component, useRef, type ReactNode } from "react"
import { useModal } from "../lib/use-modal"

/** Accessible stand-in for the search dialog while its code loads or if it fails to load. */
export const SearchNotice = ({
  message,
  onClose,
  withLink = false,
}: {
  message: string
  onClose: () => void
  withLink?: boolean
}) => {
  const ref = useRef<HTMLDivElement>(null)
  useModal(ref, onClose)
  return (
    <div
      className="search"
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label="Buscar en el catálogo"
      tabIndex={-1}
      onClick={onClose}
    >
      <div className="search__inner" onClick={(e) => e.stopPropagation()}>
        <div className="footer-find footer-find--overlay">
          <div className="footer-find__eyebrow">
            <span className="footer-find__eyebrow-mark">↘</span>
            <span role="status">{message}</span>
            <span className="footer-find__eyebrow-spacer" aria-hidden="true" />
            <button
              type="button"
              className="footer-find__close"
              onClick={onClose}
              aria-label="Cerrar buscador"
              autoFocus
            >
              Esc · Cerrar
            </button>
          </div>
          {withLink ? (
            <div className="footer-find__chips">
              <Link href="/busqueda" onClick={onClose}>
                Ir a la página de búsqueda →
              </Link>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/** Catches a failed lazy load of the search dialog so the page never breaks. */
export class SearchBoundary extends Component<
  { onClose: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (this.state.failed) {
      return (
        <SearchNotice
          message="No pudimos cargar el buscador."
          onClose={this.props.onClose}
          withLink
        />
      )
    }
    return this.props.children
  }
}
