"use client"

import Link from "next/link"
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { pageDelta, scrollEdges, type ScrollDirection, type ScrollEdges } from "../lib/hover-scroll"
import { useHoverScroll } from "./useHoverScroll"

type Props = {
  title: string
  /** «Ver todo →»: la página completa de la fila. */
  href?: string
  hrefLabel?: string
  className?: string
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
 * Fila horizontal con scroll-snap y flechas (docs/design/filosofica/minimal.jsx,
 * MnRow). Con el ratón encima las flechas desplazan de forma continua y con un
 * clic pasan ~85 % del ancho; se deshabilitan en los extremos y el CSS las
 * oculta en pantallas sin hover.
 */
const ScrollRow = ({ title, href, hrefLabel = "Ver todo →", className = "", children }: Props) => {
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
    <section className={`vt-row mn-row${className ? ` ${className}` : ""}`} aria-label={title}>
      <div className="vt-row__head">
        <h2 className="mn-row__title">{title}</h2>
        {href ? (
          <Link className="vt-row__all" href={href} data-cursor="Ver todo">
            {hrefLabel}
          </Link>
        ) : null}
      </div>
      <div className="vt-row__viewport">
        <button
          type="button"
          className="vt-row__arrow vt-row__arrow--prev"
          onClick={() => page(-1)}
          onMouseEnter={() => hover.start(-1)}
          onMouseLeave={hover.stop}
          disabled={edges.start}
          aria-label={`Anteriores en ${title}`}
        >
          ←
        </button>
        <div className="vt-row__track" ref={track} onScroll={update}>
          {children}
        </div>
        <button
          type="button"
          className="vt-row__arrow vt-row__arrow--next"
          onClick={() => page(1)}
          onMouseEnter={() => hover.start(1)}
          onMouseLeave={hover.stop}
          disabled={edges.end}
          aria-label={`Siguientes en ${title}`}
        >
          →
        </button>
      </div>
    </section>
  )
}

export default ScrollRow
