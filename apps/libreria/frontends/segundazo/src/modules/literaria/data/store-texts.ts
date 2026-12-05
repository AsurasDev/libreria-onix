import { isSegundazo } from "@lib/store-brand"
const BACKEND_URL = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000"
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || ""

export interface StoreTexts {
  // Hero section — admin metadata keys: ui_texts.hero_*
  hero_location: string      // ui_texts.hero_location  — Hero eyebrow line 1
  hero_tagline: string       // ui_texts.hero_tagline   — Hero eyebrow line 2
  hero_season: string        // ui_texts.hero_season    — Hero eyebrow line 3 (right-aligned)
  hero_subtitle: string      // ui_texts.hero_subtitle  — Hero mission paragraph
  hero_shipping: string      // ui_texts.hero_shipping  — Hero meta: shipping policy
  hero_pickup: string        // ui_texts.hero_pickup    — Hero meta: pickup policy

  // Manifesto section — admin metadata key: ui_texts.manifesto_text
  manifesto_text: string     // ui_texts.manifesto_text — Manifesto quote paragraph

}

export const DEFAULT_TEXTS: StoreTexts = {
  hero_location: "Librería online · Bogotá, Colombia",
  hero_tagline: "Librería independiente · Desde 2018",
  hero_season: "Vol. 07 — Otoño 2026",
  hero_subtitle:
    "Una librería sobre lo que se escribe, lo que se piensa y lo que todavía no tiene nombre. Una selección de ficción, ensayo y poesía de distintas épocas y lugares.",
  hero_shipping: "Envíos a toda Colombia",
  hero_pickup: "Oficinas: atención con cita previa",
  manifesto_text:
    "Creemos en los libros que se quedan; en los párrafos que se subrayan dos veces; en las librerías que venden recomiendan. Nada se vende sin haberlo leído.",
}

// Fetches store UI texts from Medusa metadata at build time (cache: 'force-cache').
// Never throws — returns DEFAULT_TEXTS on any error so the build always succeeds.
export async function getStoreTexts(): Promise<StoreTexts> {
  if (isSegundazo) return { ...DEFAULT_TEXTS,
    hero_tagline: "Libros de segunda mano", hero_season: "Otra vida, otra lectura",
    hero_subtitle: "Libros con historia que buscan su próxima lectura. Fotografías del ejemplar que recibirás y una descripción honesta de su condición.",
    manifesto_text: "Cada libro merece más de una lectura. Recuperamos ejemplares para que sus historias sigan circulando.",
  }
  try {
    // Medusa v2 has no public GET /store; the backend exposes only the texts here.
    const res = await fetch(`${BACKEND_URL}/store/ui-texts`, {
      cache: "force-cache",
      headers: {
        "Content-Type": "application/json",
        ...(PUBLISHABLE_KEY ? { "x-publishable-api-key": PUBLISHABLE_KEY } : {}),
      },
    })
    if (!res.ok) throw new Error(`Store API ${res.status}`)
    const body = await res.json()
    // The response is untyped JSON — safe to cast here because we only read known
    // keys via DEFAULT_TEXTS and always fall back to defaults (Constitution §II)
    const ui = ((body as { ui_texts?: unknown } | null)?.ui_texts ?? {}) as Record<string, unknown>
    return Object.fromEntries(
      (Object.keys(DEFAULT_TEXTS) as (keyof StoreTexts)[]).map((k) => [
        k,
        // Guard against empty strings and null: || falls back to DEFAULT_TEXTS[k] (spec US2-A2)
        (ui[k] as string) || DEFAULT_TEXTS[k],
      ])
    // Object.fromEntries returns { [k: string]: string } which doesn't overlap with
    // StoreTexts structurally — unknown intermediate is required (Constitution §II)
    ) as unknown as StoreTexts
  } catch (err) {
    console.warn("[store-texts] Failed to fetch store metadata — using DEFAULT_TEXTS", err)
    return DEFAULT_TEXTS
  }
}
