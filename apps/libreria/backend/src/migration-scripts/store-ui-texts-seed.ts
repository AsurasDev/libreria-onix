import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { updateStoresWorkflow } from "@medusajs/medusa/core-flows"
import { singleBookstore } from "../lib/bookstore"

// ============================================================
// Feature 005 — Store metadata UI texts.
//
// Idempotent seed script. Seeds DEFAULT_TEXTS into
// store.metadata.ui_texts so the storefront can render them
// from build-time fetch (cache: 'force-cache').
//
// Strategy: merge — only writes keys that are absent in the
// existing metadata, so admin-set overrides are never lost.
// Safe to re-run on every deploy.
// ============================================================

const UI_TEXTS: Record<string, string> = {
  hero_location: "Bogotá · Calle 70a #4-12",
  hero_tagline: "Librería independiente · Desde 2018",
  hero_season: "Vol. 07 — Otoño 2026",
  hero_subtitle:
    "Una librería sobre lo que se escribe, lo que se piensa y lo que todavía no tiene nombre. Curaduría de ficción, ensayo y poesía contemporánea, con énfasis en voces latinoamericanas.",
  hero_shipping: "Envíos a toda Colombia",
  hero_pickup: "Recogida en tienda — gratis",
  manifesto_text:
    "Creemos en los libros que se quedan; en los párrafos que se subrayan dos veces; en las librerías que venden recomiendan. Nada se vende sin haberlo leído.",
  newsletter_heading: "Boletín Literaria: una lectura semanal a tu correo.",
  newsletter_note: "Una vez por semana · sin spam · Cancelas cuando quieras.",
}

export default async function store_ui_texts_seed({
  container,
}: {
  container: MedusaContainer
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  // These are Literaria's texts: another bookstore's dedicated backend keeps its own.
  const single = singleBookstore()
  if (single && single !== "literaria") {
    logger.info(`BOOKSTORE_ID=${single}: los textos de Literaria no se siembran en este backend.`)
    return
  }

  logger.info("Seeding store UI texts (metadata.ui_texts)...")

  const { data: stores } = await query.graph({
    entity: "store",
    fields: ["id", "metadata"],
  })

  const store = stores[0]
  if (!store) {
    logger.error("No store found — aborting store-ui-texts-seed.")
    return
  }

  const existingMeta = (store.metadata as Record<string, unknown>) ?? {}
  const existingTexts = (existingMeta.ui_texts as Record<string, string>) ?? {}

  // Merge: only write keys absent in the current ui_texts so admin
  // overrides set after initial seed are preserved on re-runs.
  const missingKeys = Object.keys(UI_TEXTS).filter(
    (k) => !existingTexts[k]
  )

  if (missingKeys.length === 0) {
    logger.info("All ui_texts keys already present — nothing to seed.")
    return
  }

  const patch: Record<string, string> = {}
  for (const k of missingKeys) {
    patch[k] = UI_TEXTS[k]
  }

  await updateStoresWorkflow(container).run({
    input: {
      selector: { id: store.id },
      update: {
        metadata: {
          ...existingMeta,
          ui_texts: { ...existingTexts, ...patch },
        },
      },
    },
  })

  logger.info(
    `Seeded ${missingKeys.length} ui_texts key(s): ${missingKeys.join(", ")}.`
  )
}
