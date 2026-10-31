"use client"

import { useEffect, useState } from "react"

type Props = { quotes: { id: string; content: string }[]; title: string }
export default function QuoteCarousel({ quotes, title }: Props) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(true)
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)")
    const update = () => setReducedMotion(media.matches)
    update(); media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [])
  useEffect(() => {
    if (quotes.length < 2 || paused || hovered || focused || reducedMotion) return
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % quotes.length), 7000)
    return () => window.clearInterval(timer)
  }, [quotes.length, paused, hovered, focused, reducedMotion])
  const current = quotes[index % quotes.length]
  if (!current) return null
  const move = (delta: number) => { setPaused(true); setIndex((value) => (value + delta + quotes.length) % quotes.length) }
  return (
    <div className="book-quotes" role="region" aria-roledescription="carrusel" aria-label={`Citas de ${title}`}
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setFocused(false) }}>
      <div aria-live={paused || reducedMotion ? "polite" : "off"} aria-atomic="true">
        <blockquote className="book-quotes__text" dangerouslySetInnerHTML={{ __html: current.content }} />
      </div>
      {quotes.length > 1 ? <div className="book-quotes__controls">
        <button type="button" onClick={() => move(-1)} aria-label="Cita anterior">←</button>
        <span>{index % quotes.length + 1} / {quotes.length}</span>
        <button type="button" onClick={() => move(1)} aria-label="Cita siguiente">→</button>
        {!reducedMotion ? <button type="button" onClick={() => setPaused((value) => !value)} aria-label={paused ? "Reanudar citas" : "Pausar citas"}>{paused ? "Reanudar" : "Pausar"}</button> : null}
      </div> : null}
    </div>
  )
}
