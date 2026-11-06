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

// Filosófica owns its editorial home copy independently of the shared backend Store.
export async function getStoreTexts(): Promise<StoreTexts> {
  return { ...DEFAULT_TEXTS,
    hero_tagline: "Filosofía · pensamiento · ensayo",
    hero_season: "Leer para preguntar",
    hero_subtitle: "Libros para pensar el mundo y discutir sus certezas. Filosofía, pensamiento crítico y ensayos que abren nuevas preguntas.",
    manifesto_text: "Una pregunta puede cambiar una lectura. Una lectura puede cambiar la forma de pensar. Filosófica es un espacio para ambas.",
  }
}
