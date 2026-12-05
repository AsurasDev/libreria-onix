"use client"

import { storeName } from "@lib/store-brand"
import { useEffect, useState } from "react"
import type { HeroLogoVariant } from "../../components/HeroLogo"
import HeroLogo from "../../components/HeroLogo"
import SplitChars from "../../components/SplitChars"
import type { StoreTexts } from "../../data/store-texts"

// El original de Claude Design destaca esta frase en cursiva (#2 · A2). El copy
// es editable desde Medusa: si la frase no aparece, el párrafo queda sin énfasis.
const EMPHASIS = "lo que se escribe"

export const HeroSubtitle = ({ text }: { text: string }) => {
  const at = text.indexOf(EMPHASIS)
  if (at < 0) return <p>{text}</p>
  return (
    <p>
      {text.slice(0, at)}
      <em>{EMPHASIS}</em>
      {text.slice(at + EMPHASIS.length)}
    </p>
  )
}

const Hero = ({
  texts,
  catalogCount,
}: {
  texts: StoreTexts
  catalogCount: number
}) => {
  const [logoVariant, setLogoVariant] = useState<HeroLogoVariant>("tinta")
  const [logoSpeed, setLogoSpeed] = useState(12)

  useEffect(() => {
    const onTweaks = (e: CustomEvent) => {
      const detail = e.detail || {}
      if (detail.heroLogo) setLogoVariant(detail.heroLogo)
      if (detail.heroLogoSpeed) setLogoSpeed(detail.heroLogoSpeed)
    }
    window.addEventListener("literaria:tweaks", onTweaks as EventListener)
    return () => window.removeEventListener("literaria:tweaks", onTweaks as EventListener)
  }, [])

  return (
    <header className="hero">
      <span
        className="hero__ornament hero__ornament--1"
        aria-hidden="true"
      >
        <HeroLogo variant={logoVariant} speed={logoSpeed} />
      </span>
      <div className="hero__eyebrow reveal" data-reveal="eager">
        <span>{texts.hero_location}</span>
        <span>{texts.hero_tagline}</span>
        <span style={{ textAlign: "right" }}>{texts.hero_season}</span>
      </div>
      <h1 className="hero__title reveal-chars">
        <SplitChars text={storeName} />
        <span className="dot">.</span>
      </h1>
      <div className="hero__sub reveal" data-reveal="eager">
        <HeroSubtitle text={texts.hero_subtitle} />
        <div className="hero__meta">
          <div>{catalogCount} títulos en catálogo</div>
          <div>{texts.hero_shipping}</div>
          <div>{texts.hero_pickup}</div>
        </div>
      </div>
    </header>
  )
}

export default Hero
