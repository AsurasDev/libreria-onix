#!/usr/bin/env node
/* eslint-disable no-console */
// ============================================================
// Literaria — brand images seed (feature 004) against the Medusa admin REST API.
//
// What it does (idempotently):
//   1. logs in with admin credentials
//   2. ensures a parent product category "Editoriales" (handle `editoriales`)
//   3. upserts 6 publisher child categories with metadata
//      (city/since/type/blurb, + logo on 3) — these feed the storefront logos
//   4. sets metadata.image on 3 author collections (photos)
//
// Images are URLs in metadata (no file upload). The picsum URLs are PROVISIONAL
// examples — replace them with real logos/photos from the admin afterwards.
//
// Run:
//   MEDUSA_URL=https://literaria.medusajs.app \
//   MEDUSA_EMAIL=you@example.com \
//   MEDUSA_PASSWORD='...' \
//   node scripts/seed-brand-images.mjs
//
// Add --dry-run to skip writes.
// ============================================================

const MEDUSA_URL = process.env.MEDUSA_URL || "https://literaria.medusajs.app"
const EMAIL = process.env.MEDUSA_EMAIL
const PASSWORD = process.env.MEDUSA_PASSWORD
const DRY_RUN = process.argv.includes("--dry-run")

if (!EMAIL || !PASSWORD) {
  console.error("Missing MEDUSA_EMAIL / MEDUSA_PASSWORD env vars.")
  process.exit(1)
}

// ---------- Data ----------

const PUBLISHERS = [
  { slug: "anagrama", name: "Anagrama", city: "Barcelona, ES", since: 1969, type: "Independiente · Narrativa y ensayo", blurb: "Catálogo de ensayo y narrativa internacional con vocación de permanencia.", logo: "https://picsum.photos/seed/anagrama/240/240" },
  { slug: "sexto-piso", name: "Sexto Piso", city: "Ciudad de México, MX", since: 2002, type: "Independiente · Ensayo e ilustrados", blurb: "Independiente, transatlántica, con un catálogo que cruza ensayo, ficción e ilustrados.", logo: "https://picsum.photos/seed/sexto-piso/240/240" },
  { slug: "paginas-espuma", name: "Páginas de Espuma", city: "Madrid, ES", since: 1999, type: "Independiente · Especializada en cuento", blurb: "Especializada en cuento. Defiende la forma breve como territorio mayor.", logo: "https://picsum.photos/seed/paginas-espuma/240/240" },
  { slug: "random-house", name: "Random House", city: "Barcelona, ES", since: 1998, type: "Gran grupo · Narrativa contemporánea", blurb: "Sello generalista de literatura contemporánea en castellano." },
  { slug: "alfaguara", name: "Alfaguara", city: "Madrid, ES", since: 1964, type: "Gran grupo · Casa histórica", blurb: "Una de las casas históricas de la literatura en español." },
  { slug: "perifrica", name: "Periférica", city: "Cáceres, ES", since: 2006, type: "Independiente · Rescates y periferia", blurb: "Pequeña, obstinada, con una mirada periférica al canon literario." },
]

// author collection handle -> photo URL (provisional)
const AUTHOR_IMAGES = {
  "monica-ojeda": "https://picsum.photos/seed/monica-ojeda/400/400",
  "roberto-bolano": "https://picsum.photos/seed/roberto-bolano/400/400",
  "fernanda-melchor": "https://picsum.photos/seed/fernanda-melchor/400/400",
}

// ---------- HTTP helpers ----------

let TOKEN = null

async function api(path, opts = {}) {
  const headers = {
    "content-type": "application/json",
    ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
    ...(opts.headers || {}),
  }
  const res = await fetch(`${MEDUSA_URL}${path}`, { ...opts, headers })
  const text = await res.text()
  if (!res.ok) {
    throw new Error(`${opts.method || "GET"} ${path} → ${res.status}: ${text}`)
  }
  return text ? JSON.parse(text) : null
}

// ---------- Steps ----------

async function login() {
  console.log(`→ logging in as ${EMAIL} @ ${MEDUSA_URL}`)
  const data = await api("/auth/user/emailpass", {
    method: "POST",
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  })
  TOKEN = data.token
  console.log("  ✓ authenticated")
}

async function ensureEditorialesParent() {
  const { product_categories } = await api(
    `/admin/product-categories?limit=1000&fields=id,handle,name,parent_category_id`
  )
  const existing = product_categories.find((c) => c.handle === "editoriales")
  if (existing) {
    console.log(`  ✓ parent "Editoriales" already exists (${existing.id})`)
    return { parent: existing, all: product_categories }
  }
  console.log(`→ creating parent category "Editoriales"`)
  if (DRY_RUN) return { parent: { id: "dry-editoriales" }, all: product_categories }
  const created = await api("/admin/product-categories", {
    method: "POST",
    body: JSON.stringify({
      name: "Editoriales",
      handle: "editoriales",
      is_active: true,
      is_internal: false,
    }),
  })
  console.log(`  ✓ created "Editoriales" (${created.product_category.id})`)
  return { parent: created.product_category, all: product_categories }
}

async function ensurePublisherCategories(parent, all) {
  const byHandle = new Map(all.map((c) => [c.handle, c]))
  for (const p of PUBLISHERS) {
    const metadata = {
      slug: p.slug,
      city: p.city,
      since: p.since,
      type: p.type,
      blurb: p.blurb,
      ...(p.logo ? { logo: p.logo } : {}),
    }
    const existing = byHandle.get(p.slug)
    if (existing) {
      console.log(`  ✓ ${p.slug} exists — updating metadata/parent`)
      if (DRY_RUN) continue
      await api(`/admin/product-categories/${existing.id}`, {
        method: "POST",
        body: JSON.stringify({ parent_category_id: parent.id, metadata }),
      })
      continue
    }
    console.log(`→ creating publisher category ${p.slug}`)
    if (DRY_RUN) continue
    const created = await api("/admin/product-categories", {
      method: "POST",
      body: JSON.stringify({
        name: p.name,
        handle: p.slug,
        parent_category_id: parent.id,
        is_active: true,
        is_internal: false,
        metadata,
      }),
    })
    console.log(`  ✓ created ${p.slug} (${created.product_category.id})`)
  }
}

async function ensureAuthorImages() {
  const { collections } = await api(
    `/admin/collections?limit=1000&fields=id,handle,metadata`
  )
  const byHandle = new Map(collections.map((c) => [c.handle, c]))
  for (const [handle, image] of Object.entries(AUTHOR_IMAGES)) {
    const col = byHandle.get(handle)
    if (!col) {
      console.log(`  ! author collection ${handle} not found — skipping`)
      continue
    }
    const metadata = { ...(col.metadata || {}), image }
    console.log(`→ setting image on author ${handle}`)
    if (DRY_RUN) continue
    await api(`/admin/collections/${col.id}`, {
      method: "POST",
      body: JSON.stringify({ metadata }),
    })
    console.log(`  ✓ updated ${handle}`)
  }
}

// ---------- Main ----------

async function main() {
  console.log(`Brand images seed — ${DRY_RUN ? "DRY RUN" : "LIVE"} against ${MEDUSA_URL}`)
  await login()
  const { parent, all } = await ensureEditorialesParent()
  await ensurePublisherCategories(parent, all)
  await ensureAuthorImages()
  console.log("\n✓ brand images seed complete")
}

main().catch((err) => {
  console.error("\n✗ seed failed:")
  console.error(err.message || err)
  process.exit(1)
})
