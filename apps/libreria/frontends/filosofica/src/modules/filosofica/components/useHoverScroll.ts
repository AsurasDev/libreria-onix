"use client"

import { useCallback, useEffect, useRef, type RefObject } from "react"
import { HOVER_SPEED_PX, hoverStep, maxScroll, type ScrollDirection } from "../lib/hover-scroll"

/**
 * Desplazamiento continuo mientras el ratón está sobre una flecha
 * (docs/design/filosofica/minimal.jsx, useHoverScroll). El scroll-snap de la
 * fila devolvería cada paso pequeño a su sitio, así que durante el hover se
 * apagan scroll-snap-type y scroll-behavior y al salir se restauran.
 */
export function useHoverScroll(ref: RefObject<HTMLElement | null>, speed = HOVER_SPEED_PX) {
  const frame = useRef(0)

  const release = useCallback(() => {
    const el = ref.current
    if (!el) return
    el.style.scrollSnapType = ""
    el.style.scrollBehavior = ""
  }, [ref])

  const stop = useCallback(() => {
    if (frame.current) cancelAnimationFrame(frame.current)
    frame.current = 0
    release()
  }, [release])

  const start = useCallback((direction: ScrollDirection) => {
    stop()
    const el = ref.current
    if (!el) return
    el.style.scrollSnapType = "none"
    el.style.scrollBehavior = "auto"
    let position = el.scrollLeft
    const step = () => {
      const node = ref.current
      if (!node) return
      const next = hoverStep(position, direction, maxScroll(node), speed)
      position = next.position
      node.scrollLeft = position
      if (!next.done) {
        frame.current = requestAnimationFrame(step)
        return
      }
      // En el extremo la flecha se deshabilita y puede no recibir mouseleave:
      // el snap se restaura aquí.
      frame.current = 0
      release()
    }
    frame.current = requestAnimationFrame(step)
  }, [ref, speed, stop, release])

  // Al desmontar no queda ningún fotograma pendiente.
  useEffect(() => stop, [stop])

  return { start, stop }
}
