"use client"

import { useEffect, useState } from "react"
import "./tweaks.css"

type HeroLogoVariant =
  | "asterisco"
  | "sello"
  | "estrella"
  | "sol"
  | "doble"
  | "vinilo"
  | "liquido"
  | "tinta"

type Density = "amplio" | "comfy" | "denso"
type AnimLevel = "off" | "subtle" | "rich" | "max"
type ItalicStyle = "serif" | "matchBold" | "mono"

// 12 paletas claras del bundle canónico (shared.jsx L93-105) — hex exactos, mismo orden
const PALETTES = [
  { key: "cream",       label: "Crema",              colors: ["#EFE7D6","#1A1A1A","#E84A2C","#2E5A3F"], tokens: { bg:"#EFE7D6", fg:"#1A1A1A", "fg-soft":"#3A352D", "fg-muted":"#7A6F5C", accent:"#E84A2C", alt:"#2E5A3F", gold:"#B8842A" } },
  { key: "bone",        label: "Hueso",              colors: ["#F5F0E6","#2A2520","#B25E3A","#3F5A4A"], tokens: { bg:"#F5F0E6", fg:"#2A2520", "fg-soft":"#4A4137", "fg-muted":"#7E6F5C", accent:"#B25E3A", alt:"#3F5A4A", gold:"#7A5C3E" } },
  { key: "olive",       label: "Oliva",              colors: ["#D4D1A8","#1F1F12","#7A4A1F","#3F4F2A"], tokens: { bg:"#D4D1A8", fg:"#1F1F12", "fg-soft":"#3A3825", "fg-muted":"#7A7855", accent:"#7A4A1F", alt:"#3F4F2A", gold:"#7A4A1F" } },
  { key: "riso",        label: "Risograph",          colors: ["#FAEDE0","#1A1A1A","#FF3D5C","#0070F5"], tokens: { bg:"#FAEDE0", fg:"#1A1A1A", "fg-soft":"#3A352D", "fg-muted":"#8A7F70", accent:"#FF3D5C", alt:"#0070F5", gold:"#FF3D5C" } },
  { key: "memphis",     label: "Memphis",            colors: ["#FFE94A","#0F0F0F","#FF3DAA","#00C2D4"], tokens: { bg:"#FFE94A", fg:"#0F0F0F", "fg-soft":"#1F1F1F", "fg-muted":"#7A6E20", accent:"#FF3DAA", alt:"#00C2D4", gold:"#FF3DAA" } },
  { key: "lavanda",     label: "Lavanda",            colors: ["#E8DEF0","#2A1F3A","#7A4FBF","#C45A8A"], tokens: { bg:"#E8DEF0", fg:"#2A1F3A", "fg-soft":"#4A3F5A", "fg-muted":"#7E6F8C", accent:"#7A4FBF", alt:"#C45A8A", gold:"#C45A8A" } },
  { key: "glacier",     label: "Glaciar",            colors: ["#DEE8EE","#0F1A22","#0070A0","#E07A3A"], tokens: { bg:"#DEE8EE", fg:"#0F1A22", "fg-soft":"#2A3540", "fg-muted":"#6E8090", accent:"#0070A0", alt:"#E07A3A", gold:"#E07A3A" } },
  { key: "mono",        label: "Monocromo",          colors: ["#FFFFFF","#000000","#000000","#9A9A9A"], tokens: { bg:"#FFFFFF", fg:"#000000", "fg-soft":"#2A2A2A", "fg-muted":"#7A7A7A", accent:"#000000", alt:"#5A5A5A", gold:"#9A9A9A" } },
  { key: "highlighter", label: "Marcador",           colors: ["#FAFAFA","#0A0A0A","#D4F542","#FF3D5C"], tokens: { bg:"#FAFAFA", fg:"#0A0A0A", "fg-soft":"#2A2A2A", "fg-muted":"#7A7A7A", accent:"#D4F542", alt:"#FF3D5C", gold:"#D4F542" } },
  { key: "terracota",   label: "Terracota",          colors: ["#E8D5C4","#3A2419","#C0532B","#5E7A6A"], tokens: { bg:"#E8D5C4", fg:"#3A2419", "fg-soft":"#5A4030", "fg-muted":"#8A6F5C", accent:"#C0532B", alt:"#5E7A6A", gold:"#A87838" } },
  { key: "rosa",        label: "Rosa",               colors: ["#F7E1DD","#2A1418","#D6395E","#3A6E6A"], tokens: { bg:"#F7E1DD", fg:"#2A1418", "fg-soft":"#4A2A30", "fg-muted":"#8A6068", accent:"#D6395E", alt:"#3A6E6A", gold:"#B07A3A" } },
  { key: "salvia",      label: "Salvia",             colors: ["#DDE3D0","#1E2818","#5A7A2E","#A8542A"], tokens: { bg:"#DDE3D0", fg:"#1E2818", "fg-soft":"#3A4530", "fg-muted":"#6E7A5C", accent:"#5A7A2E", alt:"#A8542A", gold:"#8A6A2A" } },
]

const FONT_PAIRS: Record<string, { name: string; display: string; serif: string; mono: string }> = {
  editorial:    { name: "Editorial",     display: `"Bricolage Grotesque", system-ui, sans-serif`,    serif: `"Newsreader", Georgia, serif`,           mono: `"JetBrains Mono", ui-monospace, monospace` },
  vogue:        { name: "Vogue",         display: `"Playfair Display", "Times New Roman", serif`,    serif: `"Instrument Serif", Georgia, serif`,     mono: `"IBM Plex Mono", ui-monospace, monospace` },
  brutalist:    { name: "Brutalista",    display: `"IBM Plex Mono", ui-monospace, monospace`,         serif: `"IBM Plex Mono", ui-monospace, monospace`, mono: `"IBM Plex Mono", ui-monospace, monospace` },
  bauhaus:      { name: "Bauhaus",       display: `"Archivo Black", system-ui, sans-serif`,           serif: `"Space Grotesk", system-ui, sans-serif`, mono: `"JetBrains Mono", ui-monospace, monospace` },
  punk:         { name: "Punk",          display: `"Anton", Impact, sans-serif`,                      serif: `"Newsreader", Georgia, serif`,           mono: `"JetBrains Mono", ui-monospace, monospace` },
  pop:          { name: "Pop",           display: `"Shrikhand", Georgia, serif`,                      serif: `"Cormorant Garamond", Georgia, serif`,   mono: `"DM Mono", ui-monospace, monospace` },
  modernist:    { name: "Modernista",    display: `"Syne", system-ui, sans-serif`,                    serif: `"Cormorant Garamond", Georgia, serif`,   mono: `"Sometype Mono", ui-monospace, monospace` },
  tabloid:      { name: "Tabloide",      display: `"Big Shoulders Display", Impact, sans-serif`,      serif: `"DM Serif Display", Georgia, serif`,     mono: `"IBM Plex Mono", ui-monospace, monospace` },
  hauteCouture: { name: "Haute Couture", display: `"DM Serif Display", "Times New Roman", serif`,    serif: `"Cormorant Garamond", Georgia, serif`,   mono: `"DM Mono", ui-monospace, monospace` },
  futurist:     { name: "Futurista",     display: `"Unbounded", system-ui, sans-serif`,               serif: `"Newsreader", Georgia, serif`,           mono: `"Sometype Mono", ui-monospace, monospace` },
  americana:    { name: "Americana",     display: `"Yeseva One", Georgia, serif`,                     serif: `"Libre Caslon Display", Georgia, serif`, mono: `"IBM Plex Mono", ui-monospace, monospace` },
  cinema:       { name: "Cinema",        display: `"Bebas Neue", Impact, sans-serif`,                 serif: `"Instrument Serif", Georgia, serif`,     mono: `"JetBrains Mono", ui-monospace, monospace` },
}

const HERO_LOGOS: Record<HeroLogoVariant, string> = {
  asterisco: "Asterisco",
  sello:     "Sello circular",
  estrella:  "Estrella geométrica",
  sol:       "Sol radiante",
  doble:     "Doble capa",
  vinilo:    "Disco / vinilo",
  liquido:   "Punto líquido",
  tinta:     "Gota de tinta",
}

const DEFAULTS = {
  palette:     "cream",
  fontPair:    "editorial",
  italicStyle: "serif" as ItalicStyle,
  density:     "comfy" as Density,
  scale:       1,
  animations:  "rich" as AnimLevel,
  heroLogo:    "tinta" as HeroLogoVariant,
  heroSpeed:   12,
  findScale:   1,
  brandScale:  1,
  cursor:      false,
}

const STORAGE_KEY = "literaria-tweaks-v4"

const clamp = (n: number, min: number, max: number) =>
  Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : NaN

export default function TweaksPanel() {
  const [open, setOpen]               = useState(false)
  const [palette, setPalette]         = useState(DEFAULTS.palette)
  const [fontPair, setFontPair]       = useState(DEFAULTS.fontPair)
  const [italicStyle, setItalicStyle] = useState<ItalicStyle>(DEFAULTS.italicStyle)
  const [density, setDensity]         = useState<Density>(DEFAULTS.density)
  const [scale, setScale]             = useState(DEFAULTS.scale)
  const [animations, setAnimations]   = useState<AnimLevel>(DEFAULTS.animations)
  const [heroLogo, setHeroLogo]       = useState<HeroLogoVariant>(DEFAULTS.heroLogo)
  const [heroSpeed, setHeroSpeed]     = useState(DEFAULTS.heroSpeed)
  const [findScale, setFindScale]     = useState(DEFAULTS.findScale)
  const [brandScale, setBrandScale]   = useState(DEFAULTS.brandScale)
  const [cursor, setCursor]           = useState(DEFAULTS.cursor)

  useEffect(() => {
    try {
      // v3 guardaba paletas (oscuras) que ya no existen — se descarta junto al resto de legacy
      ;["literaria-tweaks", "literaria-tweaks-v1", "literaria-tweaks-v2", "literaria-tweaks-v3"].forEach((k) => {
        try { localStorage.removeItem(k) } catch {}
      })
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}")
      // Valores fuera del catálogo o de rango caen a DEFAULTS (FR-006)
      if (PALETTES.some((p) => p.key === saved.palette))        setPalette(saved.palette)
      if (saved.fontPair in FONT_PAIRS)                          setFontPair(saved.fontPair)
      if (["serif", "matchBold", "mono"].includes(saved.italicStyle)) setItalicStyle(saved.italicStyle)
      if (["amplio", "comfy", "denso"].includes(saved.density))  setDensity(saved.density)
      if (["off", "subtle", "rich", "max"].includes(saved.animations)) setAnimations(saved.animations)
      if (saved.heroLogo in HERO_LOGOS)                          setHeroLogo(saved.heroLogo)
      const sc = clamp(Number(saved.scale), 0.7, 1.4)
      if (!Number.isNaN(sc) && saved.scale != null)              setScale(sc)
      const hs = clamp(Number(saved.heroSpeed), 2, 40)
      if (!Number.isNaN(hs) && saved.heroSpeed != null)          setHeroSpeed(hs)
      const fs = clamp(Number(saved.findScale), 0.55, 1.6)
      if (!Number.isNaN(fs) && saved.findScale != null)          setFindScale(fs)
      const bs = clamp(Number(saved.brandScale), 0.8, 2.4)
      if (!Number.isNaN(bs) && saved.brandScale != null)         setBrandScale(bs)
      if (typeof saved.cursor === "boolean")                     setCursor(saved.cursor)
    } catch {}
  }, [])

  useEffect(() => {
    const pal  = PALETTES.find((p) => p.key === palette) || PALETTES[0]
    const pair = FONT_PAIRS[fontPair] || FONT_PAIRS.editorial
    const root = document.documentElement

    // Apply all palette tokens
    Object.entries(pal.tokens).forEach(([k, v]) =>
      root.style.setProperty(`--${k}`, v)
    )

    // Apply font pair
    root.style.setProperty("--font-display", pair.display)
    root.style.setProperty("--font-serif",   pair.serif)
    root.style.setProperty("--font-mono",    pair.mono)

    // Scale vars
    root.style.setProperty("--scale",       String(scale))
    root.style.setProperty("--find-scale",  String(findScale))
    root.style.setProperty("--brand-scale", String(brandScale))

    // Animation intensity via data-anim attribute (CSS [data-anim] selectors)
    root.setAttribute("data-anim", animations)

    // Italic style via data-italic attribute (CSS [data-italic] selectors)
    root.setAttribute("data-italic", italicStyle)

    // Grid density
    const gridMin =
      density === "denso"  ? "16rem" :
      density === "amplio" ? "22rem" :
      "18rem"
    root.style.setProperty("--grid-min", gridMin)

    // Custom cursor
    if (cursor) {
      document.body.classList.add("has-cursor")
    } else {
      document.body.classList.remove("has-cursor")
    }

    // Notify other components (Hero logo, etc.)
    window.dispatchEvent(new CustomEvent("literaria:tweaks", {
      detail: { heroLogo, heroLogoSpeed: heroSpeed, animations, cursor },
    }))

    // Persist
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      palette, fontPair, italicStyle, density, scale,
      animations, heroLogo, heroSpeed, findScale, brandScale, cursor,
    }))
  }, [palette, fontPair, italicStyle, density, scale, animations, heroLogo, heroSpeed, findScale, brandScale, cursor])

  const reset = () => {
    setPalette(DEFAULTS.palette)
    setFontPair(DEFAULTS.fontPair)
    setItalicStyle(DEFAULTS.italicStyle)
    setDensity(DEFAULTS.density)
    setScale(DEFAULTS.scale)
    setAnimations(DEFAULTS.animations)
    setHeroLogo(DEFAULTS.heroLogo)
    setHeroSpeed(DEFAULTS.heroSpeed)
    setFindScale(DEFAULTS.findScale)
    setBrandScale(DEFAULTS.brandScale)
    setCursor(DEFAULTS.cursor)
  }

  return (
    <>
      <button
        className="tweaks-toggle"
        type="button"
        onClick={() => setOpen(!open)}
        title="Personalizar diseño"
        aria-label="Abrir panel de personalización"
      >
        ⚙
      </button>

      {open && (
        <div className="tweaks-panel">
          <div className="tweaks-header">
            <h3>Personalizar</h3>
            <button type="button" onClick={() => setOpen(false)}>✕</button>
          </div>

          <div className="tweaks-group">
            <label>Paleta — {PALETTES.find((p) => p.key === palette)?.label}</label>
            <div className="tweaks-grid">
              {PALETTES.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  className={`tweaks-swatch ${palette === p.key ? "is-active" : ""}`}
                  style={{
                    background: `linear-gradient(135deg, ${p.colors[0]} 50%, ${p.colors[2]} 50%)`,
                    outline: palette === p.key ? `2px solid ${p.colors[1]}` : "none",
                  }}
                  onClick={() => setPalette(p.key)}
                  title={p.label}
                />
              ))}
            </div>
          </div>

          <div className="tweaks-group">
            <label>Tipografía</label>
            <div className="tweaks-select">
              {Object.entries(FONT_PAIRS).map(([k, v]) => (
                <button
                  key={k}
                  type="button"
                  className={`tweaks-option ${fontPair === k ? "is-active" : ""}`}
                  onClick={() => setFontPair(k)}
                >
                  {v.name}
                </button>
              ))}
            </div>
          </div>

          <div className="tweaks-group">
            <label>Cursiva en títulos</label>
            <div className="tweaks-radio">
              {([
                { value: "serif",     label: "Serif itálica" },
                { value: "matchBold", label: "Titular en cursiva" },
                { value: "mono",      label: "Mono mayúsculas" },
              ] as const).map(({ value, label }) => (
                <label key={value}>
                  <input
                    type="radio"
                    name="italic"
                    value={value}
                    checked={italicStyle === value}
                    onChange={() => setItalicStyle(value)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          <div className="tweaks-group">
            <label>Logotipo giratorio</label>
            <div className="tweaks-select">
              {(Object.keys(HERO_LOGOS) as HeroLogoVariant[]).map((logo) => (
                <button
                  key={logo}
                  type="button"
                  className={`tweaks-option ${heroLogo === logo ? "is-active" : ""}`}
                  onClick={() => setHeroLogo(logo)}
                >
                  {HERO_LOGOS[logo]}
                </button>
              ))}
            </div>
          </div>

          <div className="tweaks-group">
            <label>Velocidad logo: {heroSpeed}s</label>
            <input
              type="range"
              min="2"
              max="40"
              step="1"
              value={heroSpeed}
              onChange={(e) => setHeroSpeed(parseInt(e.target.value))}
            />
          </div>

          <div className="tweaks-group">
            <label>Logotipo nav: {(brandScale * 100).toFixed(0)}%</label>
            <input
              type="range"
              min="0.8"
              max="2.4"
              step="0.05"
              value={brandScale}
              onChange={(e) => setBrandScale(parseFloat(e.target.value))}
            />
          </div>

          <div className="tweaks-group">
            <label>Densidad catálogo</label>
            <div className="tweaks-radio">
              {(["amplio", "comfy", "denso"] as Density[]).map((d) => (
                <label key={d}>
                  <input
                    type="radio"
                    name="density"
                    value={d}
                    checked={density === d}
                    onChange={() => setDensity(d)}
                  />
                  {d.charAt(0).toUpperCase() + d.slice(1)}
                </label>
              ))}
            </div>
          </div>

          <div className="tweaks-group">
            <label>Buscador: {(findScale * 100).toFixed(0)}%</label>
            <input
              type="range"
              min="0.55"
              max="1.6"
              step="0.05"
              value={findScale}
              onChange={(e) => setFindScale(parseFloat(e.target.value))}
            />
          </div>

          <div className="tweaks-group">
            <label>Escala tipografía: {(scale * 100).toFixed(0)}%</label>
            <input
              type="range"
              min="0.7"
              max="1.4"
              step="0.05"
              value={scale}
              onChange={(e) => setScale(parseFloat(e.target.value))}
            />
          </div>

          <div className="tweaks-group">
            <label>Animaciones</label>
            <div className="tweaks-radio">
              {([
                { value: "off",    label: "Desactivadas" },
                { value: "subtle", label: "Sutil" },
                { value: "rich",   label: "Rica" },
                { value: "max",    label: "Máx" },
              ] as const).map(({ value, label }) => (
                <label key={value}>
                  <input
                    type="radio"
                    name="animations"
                    value={value}
                    checked={animations === value}
                    onChange={() => setAnimations(value)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>

          <div className="tweaks-group">
            <label>
              <input
                type="checkbox"
                checked={cursor}
                onChange={(e) => setCursor(e.target.checked)}
              />
              {" "}Cursor personalizado
            </label>
          </div>

          <button type="button" className="tweaks-reset" onClick={reset}>
            Restablecer todo
          </button>
        </div>
      )}
    </>
  )
}
