"use client"

import FrequentSearches from "./FrequentSearches"

import { useRouter, useParams } from "next/navigation"
import { useEffect, useState } from "react"

const SEARCH_HINTS = [
  "un autor…",
  "el nombre de un libro…",
  "una ciudad…",
  "un país imaginado…",
  "un planeta…",
  "una palabra suelta…",
  "el año en que naciste…",
  "una editorial pequeña…",
  "lo que sea.",
]



type Props = {
  /** overlay mode — used inside SearchOverlay */
  overlay?: boolean
  /** trigger mode — fires literaria:open-search event instead of navigating (home footer) */
  trigger?: boolean
  onClose?: () => void
  initialQuery?: string
}

const FooterSearch = ({ overlay = false, trigger = false, onClose, initialQuery = "" }: Props) => {
  const router = useRouter()
  const { countryCode } = useParams<{ countryCode: string }>()
  const cc = countryCode || "co"
  const [hintIdx, setHintIdx] = useState(0)

  useEffect(() => {
    const id = setInterval(
      () => setHintIdx((n) => (n + 1) % SEARCH_HINTS.length),
      2200
    )
    return () => clearInterval(id)
  }, [])

  const open = (value?: string) => {
    window.dispatchEvent(
      new CustomEvent("literaria:open-search", { detail: value || "" })
    )
  }

  // Overlay / navigate mode: full search form
  const go = (value?: string) => {
    const v = (value ?? "").trim()
    const url = v ? `/busqueda?q=${encodeURIComponent(v)}` : `/busqueda`
    router.push(url)
    onClose?.()
  }

  // Trigger mode: render a button that opens the overlay (home footer)
  if (trigger) {
    return (
      <div className="footer-find">
        <div className="footer-find__eyebrow">
          <span className="footer-find__eyebrow-mark">↘</span>
          <span>Buscador · nuestro catálogo</span>
          <span className="footer-find__eyebrow-spacer" aria-hidden="true" />
          <span className="footer-find__eyebrow-hint">
            Pulsa <kbd>⌘</kbd>+<kbd>K</kbd> en cualquier momento
          </span>
        </div>

        <button
          type="button"
          className="footer-find__form footer-find__form--trigger"
          onClick={() => open()}
          data-cursor="Buscar"
          aria-label="Abrir buscador"
        >
          <span className="footer-find__icon" aria-hidden="true">⌕</span>
          <div className="footer-find__inputwrap">
            <span className="footer-find__ghost" key={hintIdx} aria-hidden="true">
              <em>{SEARCH_HINTS[hintIdx]}</em>
            </span>
          </div>
          <span className="footer-find__go" aria-hidden="true">
            Buscar<span className="dot">.</span>
          </span>
        </button>

        <FrequentSearches onSearch={go} />
      </div>
    )
  }



  return (
    <div className={`footer-find ${overlay ? "footer-find--overlay" : ""}`}>
      <div className="footer-find__eyebrow">
        <span className="footer-find__eyebrow-mark">↘</span>
        <span>Buscador · nuestro catálogo</span>
        <span className="footer-find__eyebrow-spacer" aria-hidden="true" />
        {overlay && onClose ? (
          <button
            type="button"
            className="footer-find__close"
            onClick={onClose}
            data-cursor="Cerrar"
          >
            Esc · Cerrar
          </button>
        ) : (
          <span className="footer-find__eyebrow-hint">
            Pulsa <kbd>⌘</kbd>+<kbd>K</kbd> en cualquier momento
          </span>
        )}
      </div>

      <form
        className="footer-find__form"
        onSubmit={(e) => {
          e.preventDefault()
          const input = (e.currentTarget as HTMLFormElement).querySelector("input") as HTMLInputElement
          go(input?.value)
        }}
        data-cursor="Buscar"
      >
        <span className="footer-find__icon" aria-hidden="true">⌕</span>
        <div className="footer-find__inputwrap">
          <input
            className="footer-find__input"
            defaultValue={initialQuery}
            placeholder=" "
            autoComplete="off"
            aria-label="Busca lo que quieras"
            autoFocus={overlay}
          />
          <span className="footer-find__ghost" key={hintIdx} aria-hidden="true">
            <em>{SEARCH_HINTS[hintIdx]}</em>
          </span>
        </div>
        <button type="submit" className="footer-find__go" data-cursor="Buscar">
          Buscar<span className="dot">.</span>
        </button>
      </form>

      <FrequentSearches onSearch={go} />
    </div>
  )
}

export default FooterSearch
