/**
 * Colecciones de filosofía de Filosófica (#55, #65).
 *
 * `metadata.collection_slug` de un producto de Filosófica se deriva de sus
 * materias Thema, que se editan en Directus y llegan a Medusa a través de
 * Akeneo (`onix_thema`). La regla es determinista y no depende del orden de
 * las materias: gana la primera regla de la lista que encaja. Un libro sin
 * materias que encajen queda sin colección. `nuevos` no sale de las materias
 * (depende de la fecha): solo lo pone una persona y la derivación lo respeta.
 *
 * La explicación completa está en docs/colecciones-catalogo.md.
 */

export const PHILOSOPHY_COLLECTION_SLUGS = Object.freeze([
  "antigua",
  "moderna",
  "contemporanea",
  "etica",
  "latinoamericana",
  "estetica",
  "ensayo",
  "nuevos",
] as const)

export type PhilosophyCollectionSlug = (typeof PHILOSOPHY_COLLECTION_SLUGS)[number]

type Rule = { slug: PhilosophyCollectionSlug; matches: (codes: readonly string[]) => boolean }

/** Materias de filosofía en Thema: QD y sus descendientes. */
const isPhilosophy = (code: string) => code.startsWith("QD")
/** Calificadores de lugar de Thema para México, Centroamérica, Sudamérica y el Caribe. */
const isLatinAmerica = (code: string) => code.startsWith("1KL") || code.startsWith("1KJ")

const any = (...prefixes: string[]) => (codes: readonly string[]) =>
  codes.some((code) => prefixes.some((prefix) => code.startsWith(prefix)))

/** En orden de prioridad: el tema o el lugar pesan más que la época, y la época más que la forma. */
const RULES: readonly Rule[] = Object.freeze([
  { slug: "latinoamericana", matches: (codes) => codes.some(isPhilosophy) && codes.some(isLatinAmerica) },
  { slug: "estetica", matches: any("QDTN") },
  { slug: "etica", matches: any("QDTQ", "QDTS") },
  { slug: "antigua", matches: any("QDHA") },
  { slug: "moderna", matches: any("QDHH", "QDHM", "QDHR1") },
  { slug: "contemporanea", matches: any("QDHR3", "QDHR5", "QDHR7", "QDHR9") },
  { slug: "ensayo", matches: any("DNL", "QDX") },
])

/** Akeneo guarda los códigos Thema con `_` en lugar de `-` (themaToAkeneo). */
export function normalizeThemaCode(code: string): string {
  return code.trim().toUpperCase().replace(/_/g, "-")
}

export function philosophyCollectionSlug(subjects: readonly unknown[] | null | undefined): PhilosophyCollectionSlug | undefined {
  const codes = (subjects ?? [])
    .filter((code): code is string => typeof code === "string" && code.trim() !== "")
    .map(normalizeThemaCode)
  return RULES.find((rule) => rule.matches(codes))?.slug
}

/**
 * Valor de `metadata.collection_slug` para un producto de Filosófica: conserva
 * `nuevos` si una persona lo asignó y, si no, lo deriva de las materias.
 * `null` significa sin colección y borra un valor anterior que ya no encaja.
 */
export function filosoficaCollectionSlug(current: unknown, subjects: readonly unknown[] | null | undefined): PhilosophyCollectionSlug | null {
  if (current === "nuevos") return "nuevos"
  return philosophyCollectionSlug(subjects) ?? null
}

export type CollectionProduct = {
  id: string
  handle?: string | null
  metadata?: Record<string, unknown> | null
}

export type CollectionChange = {
  id: string
  handle: string | null
  from: string | null
  to: string | null
}

export type CollectionPlan = {
  /** Productos de Filosófica revisados. */
  checked: number
  /** Cambios necesarios; un producto que ya tiene el valor correcto no aparece. */
  changes: CollectionChange[]
  /** Productos de Filosófica por colección resultante; `sin colección` agrupa los que no encajan. */
  totals: Record<string, number>
}

export const WITHOUT_COLLECTION = "sin colección"

const isFilosofica = (product: CollectionProduct) => product.metadata?.bookstore_id === "filosofica"

const currentSlug = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value : null

/**
 * Calcula, sin escribir nada, qué `collection_slug` debe llevar cada producto
 * de Filosófica según las materias guardadas en `metadata.subjects`.
 */
export function planPhilosophyCollections(products: readonly CollectionProduct[]): CollectionPlan {
  const changes: CollectionChange[] = []
  const totals: Record<string, number> = {}
  let checked = 0
  for (const product of [...products].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!isFilosofica(product)) continue
    checked += 1
    const metadata = product.metadata ?? {}
    const from = currentSlug(metadata.collection_slug)
    const to = filosoficaCollectionSlug(from, Array.isArray(metadata.subjects) ? metadata.subjects : [])
    totals[to ?? WITHOUT_COLLECTION] = (totals[to ?? WITHOUT_COLLECTION] ?? 0) + 1
    if (from !== to) changes.push({ id: product.id, handle: product.handle ?? null, from, to })
  }
  return { checked, changes, totals }
}
