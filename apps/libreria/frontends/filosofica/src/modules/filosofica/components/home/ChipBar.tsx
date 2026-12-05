"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { pageDelta, scrollEdges, type ScrollDirection, type ScrollEdges } from "../../lib/hover-scroll"
import { useHoverScroll } from "../useHoverScroll"

type Props = {
  /** Qué recorre la barra, en plural y minúscula («autores»). */
  label: string
  children: ReactNode
}

const prefersReducedMotion = () => {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches
  } catch {
    return false
  }
}

/**
 * Barra de una sola línea con scroll horizontal, máscara de desvanecido en los
 * bordes y las flechas de las filas del inicio (docs/design/filosofica/
 * minimal.jsx, MnChipBar): con el ratón encima desplazan de forma continua y
 * con un clic pasan una página; se deshabilitan en los extremos y el CSS las
 * oculta en pantallas sin hover.
 */
const ChipBar = ({ label, children }: Props) => {
  const track = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState<ScrollEdges>({ start: true, end: false })
  const update = useCallback(() => {
    const el = track.current
    if (el) setEdges(scrollEdges(el))
  }, [])
  useEffect(() => {
    update()
    window.addEventListener("resize", update)
    return () => window.removeEventListener("resize", update)
  }, [update])
  const hover = useHoverScroll(track)
  const page = (direction: ScrollDirection) => {
    hover.stop()
    const el = track.current
    if (!el) return
    el.scrollBy({ left: pageDelta(el.clientWidth, direction), behavior: prefersReducedMotion() ? "auto" : "smooth" })
  }

  return (
    <div className="mn-chipbar">
      <button
        type="button"
        className="mn-chipbar__arrow"
        onClick={() => page(-1)}
        onMouseEnter={() => hover.start(-1)}
        onMouseLeave={hover.stop}
        disabled={edges.start}
        aria-label={`Anteriores ${label}`}
      >
        ←
      </button>
      <div className="mn-chips mn-chips--line" role="group" aria-label={label} ref={track} onScroll={update}>
        {children}
      </div>
      <button
        type="button"
        className="mn-chipbar__arrow"
        onClick={() => page(1)}
        onMouseEnter={() => hover.start(1)}
        onMouseLeave={hover.stop}
        disabled={edges.end}
        aria-label={`Siguientes ${label}`}
      >
        →
      </button>
    </div>
  )
}

export default ChipBar
