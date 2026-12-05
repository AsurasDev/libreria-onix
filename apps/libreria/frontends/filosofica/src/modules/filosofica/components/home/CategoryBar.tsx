"use client"

import { useRef, type KeyboardEvent } from "react"
import { HOME_PANEL_ID, tabId, tabKeyTarget, type CategoryTab } from "../../lib/categories"

type Props = {
  tabs: CategoryTab[]
  /** Categoría activa; null cuando se ven las filas. */
  active: string | null
  onPick: (key: string) => void
}

const SearchIcon = () => (
  <svg className="mn-cat__icon" viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
    <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
    <path d="M13 13l4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
)

const kindClass: Record<CategoryTab["kind"], string> = {
  search: " mn-cat--search",
  collection: "",
  group: " mn-cat--search mn-cat--group",
  saved: " mn-cat--search mn-cat--saved",
}

/**
 * Barra sticky de categorías bajo el Nav (docs/design/filosofica/minimal.jsx,
 * MnCategories). Es una lista de pestañas: una sola entra en el orden de
 * tabulación y las flechas, Inicio y Fin mueven el foco entre ellas.
 */
const CategoryBar = ({ tabs, active, onPick }: Props) => {
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  const focusable = active !== null && tabs.some((t) => t.key === active) ? active : tabs[0]?.key
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((t) => t.key === (event.target as HTMLElement).dataset?.tab)
    if (index < 0) return
    const target = tabKeyTarget(index, event.key, tabs.length)
    if (target === null) return
    event.preventDefault()
    buttons.current[target]?.focus()
  }

  return (
    <nav className="mn-cats" aria-label="Categorías">
      <div className="mn-cats__track" role="tablist" aria-label="Categorías" onKeyDown={onKeyDown}>
        {tabs.map((tab, i) => {
          const selected = tab.key === active
          return (
            <button
              key={tab.key}
              ref={(el) => { buttons.current[i] = el }}
              id={tabId(tab.key)}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={HOME_PANEL_ID}
              tabIndex={tab.key === focusable ? 0 : -1}
              data-tab={tab.key}
              className={`mn-cat${kindClass[tab.kind]}${selected ? " is-active" : ""}`}
              style={tab.color ? ({ "--cat": tab.color } as React.CSSProperties) : undefined}
              onClick={() => onPick(tab.key)}
              data-cursor={tab.label}
            >
              <span className="mn-cat__name">
                {tab.kind === "search" ? <SearchIcon /> : null}
                {tab.kind === "saved" ? <span className="mn-cat__icon" aria-hidden="true">♡</span> : null}
                {tab.label}
              </span>
              {typeof tab.count === "number" ? <span className="mn-cat__n">{tab.count}</span> : null}
            </button>
          )
        })}
      </div>
    </nav>
  )
}

export default CategoryBar
