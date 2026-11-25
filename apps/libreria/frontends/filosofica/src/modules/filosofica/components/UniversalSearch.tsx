"use client"

import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { HINT_INTERVAL_MS, SEARCH_CHIPS, SEARCH_HINTS, searchHref } from "../lib/search"

/** Abre el SearchOverlay del Shell con una consulta inicial (⌘K usa el mismo canal). */
export const openSearchOverlay = (seed = "") => {
  window.dispatchEvent(new CustomEvent("literaria:open-search", { detail: seed }))
}

type LiveProps = {
  /** En línea: el campo es real y la vista filtra mientras se escribe (inicio, «Buscar»). */
  mode: "live"
  value: string
  onChange: (value: string) => void
  /** Pone el foco en el campo al montarse. */
  autoFocus?: boolean
  className?: string
}

type TriggerProps = {
  /** Disparador: el campo y los chips abren el buscador (pie de página). */
  mode: "trigger"
  className?: string
}

type Props = LiveProps | TriggerProps

/**
 * Buscador universal de Filosófica (docs/design/filosofica/shared.jsx,
 * FooterSearch, y minimal.jsx, MnSearch): campo grande con sugerencias que
 * rotan y chips de temas de filosofía. Sin textos explicativos: ni rótulo
 * «Buscador · nuestro catálogo» ni pista de ⌘K.
 */
const UniversalSearch = (props: Props) => {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [hintIdx, setHintIdx] = useState(0)
  const live = props.mode === "live"
  const value = live ? props.value : ""
  const autoFocus = live && props.autoFocus === true

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus()
  }, [autoFocus])

  // La sugerencia solo rota con el campo vacío; al escribir desaparece.
  useEffect(() => {
    if (value) return
    const id = setInterval(() => setHintIdx((n) => (n + 1) % SEARCH_HINTS.length), HINT_INTERVAL_MS)
    return () => clearInterval(id)
  }, [value])

  const ghost = (
    <span className="footer-find__ghost" key={hintIdx} aria-hidden="true">
      <em>{SEARCH_HINTS[hintIdx]}</em>
    </span>
  )
  const className = ["footer-find", "fi-find", live ? "footer-find--overlay" : "", props.className ?? ""]
    .filter(Boolean)
    .join(" ")

  if (props.mode === "trigger") {
    return (
      <div className={className}>
        <button
          type="button"
          className="footer-find__form footer-find__form--trigger"
          onClick={() => openSearchOverlay()}
          data-cursor="Buscar"
          aria-label="Abrir buscador"
        >
          <span className="footer-find__icon" aria-hidden="true">⌕</span>
          <span className="footer-find__inputwrap">{ghost}</span>
          <span className="footer-find__go" aria-hidden="true">
            Buscar<span className="dot">.</span>
          </span>
        </button>
        <div className="footer-find__chips">
          {SEARCH_CHIPS.map((chip) => (
            <button key={chip} type="button" onClick={() => openSearchOverlay(chip)}>{chip}</button>
          ))}
        </div>
      </div>
    )
  }

  const { onChange } = props
  const pick = (next: string) => {
    onChange(next)
    inputRef.current?.focus()
  }

  return (
    <div className={className}>
      <form
        className="footer-find__form"
        role="search"
        onSubmit={(event) => {
          event.preventDefault()
          const href = searchHref(value)
          if (href) router.push(href)
        }}
      >
        <span className="footer-find__icon" aria-hidden="true">⌕</span>
        <div className="footer-find__inputwrap">
          <input
            ref={inputRef}
            className="footer-find__input"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder=" "
            autoComplete="off"
            aria-label="Busca lo que quieras"
          />
          {value ? null : ghost}
        </div>
        {value ? (
          <button type="button" className="footer-find__go" onClick={() => pick("")} data-cursor="Limpiar">
            Limpiar<span className="dot">.</span>
          </button>
        ) : (
          <button type="submit" className="footer-find__go" data-cursor="Buscar">
            Buscar<span className="dot">.</span>
          </button>
        )}
      </form>
      {value ? null : (
        <div className="footer-find__chips">
          {SEARCH_CHIPS.map((chip) => (
            <button key={chip} type="button" onClick={() => pick(chip)}>{chip}</button>
          ))}
        </div>
      )}
    </div>
  )
}

export default UniversalSearch
