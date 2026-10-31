#!/usr/bin/env node
/* eslint-disable no-console */
// ============================================================
// Literaria — one-off seed against the Medusa admin REST API.
//
// What it does (idempotently):
//   1. logs in with admin credentials
//   2. ensures the store supports COP and adds a Colombia region
//   3. creates a tax region for CO
//   4. deletes the clothing seed (products + categories)
//   5. creates the 8 Literaria categories (colecciones)
//   6. creates the 20 Literaria books, each with full metadata
//      (author, publisher, year, pages, isbn, format, lang, weight,
//      country, color, fg) and prices in COP.
//
// Run:
//   MEDUSA_URL=https://literaria.medusajs.app \
//   MEDUSA_EMAIL=you@example.com \
//   MEDUSA_PASSWORD='...' \
//   node scripts/seed-literaria.mjs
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

const COLLECTIONS = [
  { slug: "ficcion", name: "Ficción contemporánea", count: 184, bg: "#E0563A", fg: "#0F0F10" },
  { slug: "poesia", name: "Poesía latinoamericana", count: 96, bg: "#D9C58A", fg: "#0F0F10" },
  { slug: "ensayo", name: "Ensayo", count: 62, bg: "#A9B8A0", fg: "#0F0F10" },
  { slug: "cronica", name: "Crónica", count: 41, bg: "#1C1815", fg: "#F5F1E8" },
  { slug: "editorial-indie", name: "Editorial independiente", count: 73, bg: "#F5F1E8", fg: "#0F0F10" },
  { slug: "teatro", name: "Teatro", count: 28, bg: "#7A5C3E", fg: "#F5F1E8" },
  { slug: "clasicos", name: "Clásicos del siglo XX", count: 112, bg: "#3F5A4A", fg: "#F5F1E8" },
  { slug: "nuevos", name: "Nuevos autores", count: 47, bg: "#E0563A", fg: "#F5F1E8" },
]

const AUTHORS = [
  { slug: "monica-ojeda", name: "Mónica Ojeda", country: "EC", born: 1988, bio: "Narradora ecuatoriana radicada en Madrid. Su obra explora el cuerpo, el horror cotidiano y los rituales privados de la adolescencia." },
  { slug: "roberto-bolano", name: "Roberto Bolaño", country: "CL", born: 1953, died: 2003, bio: "Poeta y narrador chileno. Renovó la novela latinoamericana con una mezcla de policiaco, ensayo y diario de juventud." },
  { slug: "fernanda-melchor", name: "Fernanda Melchor", country: "MX", born: 1982, bio: "Veracruzana. Cronista y novelista de la violencia. Su prosa es río continuo, sin párrafos, hecha de testimonio." },
  { slug: "alejandro-zambra", name: "Alejandro Zambra", country: "CL", born: 1975, bio: "Poeta de formación que escribe novelas que son a su vez ensayos sobre lo que significa escribir." },
  { slug: "samanta-schweblin", name: "Samanta Schweblin", country: "AR", born: 1978, bio: "Cuentista argentina. Sus historias breves operan con la lógica del sueño y la tensión del thriller." },
  { slug: "pilar-quintana", name: "Pilar Quintana", country: "CO", born: 1972, bio: "Caleña. Novelista del Pacífico colombiano y de las relaciones que la maternidad fractura." },
  { slug: "juan-gabriel-vasquez", name: "Juan Gabriel Vásquez", country: "CO", born: 1973, bio: "Bogotano. Recoge medio siglo de violencia colombiana en novelas de aliento histórico." },
  { slug: "brenda-navarro", name: "Brenda Navarro", country: "MX", born: 1982, bio: "Mexicana. Escribe sobre cuidados, migración y la economía emocional de las mujeres." },
]

const PUBLISHERS = [
  { slug: "anagrama", name: "Anagrama", city: "Barcelona, ES", since: 1969, blurb: "Catálogo de ensayo y narrativa internacional con vocación de permanencia." },
  { slug: "sexto-piso", name: "Sexto Piso", city: "Ciudad de México, MX", since: 2002, blurb: "Independiente, transatlántica, con un catálogo que cruza ensayo, ficción e ilustrados." },
  { slug: "paginas-espuma", name: "Páginas de Espuma", city: "Madrid, ES", since: 1999, blurb: "Especializada en cuento. Defiende la forma breve como territorio mayor." },
  { slug: "random-house", name: "Random House", city: "Barcelona, ES", since: 1998, blurb: "Sello generalista de literatura contemporánea en castellano." },
  { slug: "alfaguara", name: "Alfaguara", city: "Madrid, ES", since: 1964, blurb: "Una de las casas históricas de la literatura en español." },
  { slug: "perifrica", name: "Periférica", city: "Cáceres, ES", since: 2006, blurb: "Pequeña, obstinada, con una mirada periférica al canon literario." },
]

const SYNOPSES = {
  mandibula: "Una novela sobre el horror que se cuela entre amigas adolescentes. Mónica Ojeda combina mitología, internet creepypasta y un internado en Guayaquil para escribir la pulsión del miedo desde adentro.",
  "pedro-paramo": "Comala, un pueblo de muertos que hablan. Juan Rulfo escribió en 124 páginas la novela más influyente de la literatura mexicana.",
  rayuela: "Una novela que se puede leer de muchas maneras. Cortázar inventa un juego, una ciudad doble (París y Buenos Aires) y una pareja imposible.",
  ficciones: "Borges en estado puro. Bibliotecas infinitas, mapas que coinciden con el territorio, libros que se ramifican. Diecisiete cuentos para entender el siglo XX.",
  "los-detectives-salvajes": "Dos jóvenes poetas, Arturo Belano y Ulises Lima, buscan a Cesárea Tinajero por el desierto de Sonora.",
}

const DEFAULT_SYN = "Un libro que recomendamos sin pedir disculpas. Pasá por la tienda en Bogotá o pedilo con envío a cualquier parte de Colombia."

const BOOKS = [
  { id: 1, slug: "pedro-paramo", title: "Pedro Páramo", author: "Juan Rulfo", publisher: "RM", year: 1955, country: "MX", pages: 124, genre: "Ficción", collection: "clasicos", price: 48000, stock: 7, color: "#E0563A", fg: "#0F0F10", isbn: "978-84-17511-39-0", format: "Tapa blanda", lang: "Español", weight: 180 },
  { id: 2, slug: "rayuela", title: "Rayuela", author: "Julio Cortázar", publisher: "Alfaguara", year: 1963, country: "AR", pages: 736, genre: "Ficción", collection: "clasicos", price: 89000, stock: 4, color: "#D9C58A", fg: "#0F0F10", isbn: "978-84-204-3527-4", format: "Tapa dura", lang: "Español", weight: 720 },
  { id: 3, slug: "ficciones", title: "Ficciones", author: "Jorge Luis Borges", publisher: "Debolsillo", year: 1944, country: "AR", pages: 224, genre: "Ficción", collection: "clasicos", price: 52000, stock: 12, color: "#A9B8A0", fg: "#0F0F10", isbn: "978-84-9759-220-2", format: "Tapa blanda", lang: "Español", weight: 200 },
  { id: 4, slug: "mandibula", title: "Mandíbula", author: "Mónica Ojeda", publisher: "Páginas de Espuma", year: 2018, country: "EC", pages: 280, genre: "Ficción", collection: "nuevos", price: 65000, stock: 9, color: "#1C1815", fg: "#F5F1E8", isbn: "978-84-8393-242-8", format: "Tapa blanda", lang: "Español", weight: 320 },
  { id: 5, slug: "distancia-de-rescate", title: "Distancia de rescate", author: "Samanta Schweblin", publisher: "Random House", year: 2014, country: "AR", pages: 144, genre: "Ficción", collection: "ficcion", price: 45000, stock: 6, color: "#7A5C3E", fg: "#F5F1E8", isbn: "978-84-397-2966-2", format: "Tapa blanda", lang: "Español", weight: 160 },
  { id: 6, slug: "temporada-de-huracanes", title: "Temporada de huracanes", author: "Fernanda Melchor", publisher: "Random House", year: 2017, country: "MX", pages: 224, genre: "Ficción", collection: "ficcion", price: 58000, stock: 3, color: "#E0563A", fg: "#F5F1E8", isbn: "978-84-397-3245-7", format: "Tapa blanda", lang: "Español", weight: 240 },
  { id: 7, slug: "poeta-chileno", title: "Poeta chileno", author: "Alejandro Zambra", publisher: "Anagrama", year: 2020, country: "CL", pages: 432, genre: "Ficción", collection: "ficcion", price: 72000, stock: 5, color: "#3F5A4A", fg: "#F5F1E8", isbn: "978-84-339-9929-3", format: "Tapa blanda", lang: "Español", weight: 480 },
  { id: 8, slug: "los-detectives-salvajes", title: "Los detectives salvajes", author: "Roberto Bolaño", publisher: "Anagrama", year: 1998, country: "CL", pages: 609, genre: "Ficción", collection: "clasicos", price: 95000, stock: 2, color: "#F5F1E8", fg: "#0F0F10", isbn: "978-84-339-6863-3", format: "Tapa dura", lang: "Español", weight: 600 },
  { id: 9, slug: "antologia-poetica-fuertes", title: "Antología poética", author: "Gloria Fuertes", publisher: "Cátedra", year: 1970, country: "ES", pages: 192, genre: "Poesía", collection: "poesia", price: 42000, stock: 8, color: "#D9C58A", fg: "#0F0F10", isbn: "978-84-376-3204-5", format: "Tapa blanda", lang: "Español", weight: 180 },
  { id: 10, slug: "el-laberinto-de-la-soledad", title: "El laberinto de la soledad", author: "Octavio Paz", publisher: "FCE", year: 1950, country: "MX", pages: 256, genre: "Ensayo", collection: "ensayo", price: 55000, stock: 11, color: "#A9B8A0", fg: "#0F0F10", isbn: "978-607-16-0259-3", format: "Tapa blanda", lang: "Español", weight: 280 },
  { id: 11, slug: "los-recuerdos-del-porvenir", title: "Los recuerdos del porvenir", author: "Elena Garro", publisher: "Joaquín Mortiz", year: 1963, country: "MX", pages: 320, genre: "Ficción", collection: "clasicos", price: 68000, stock: 4, color: "#B25E3A", fg: "#F5F1E8", isbn: "978-607-31-1745-6", format: "Tapa blanda", lang: "Español", weight: 360 },
  { id: 12, slug: "casas-vacias", title: "Casas vacías", author: "Brenda Navarro", publisher: "Sexto Piso", year: 2019, country: "MX", pages: 160, genre: "Ficción", collection: "nuevos", price: 55000, stock: 6, color: "#0F0F10", fg: "#F5F1E8", isbn: "978-84-17517-95-7", format: "Tapa blanda", lang: "Español", weight: 180 },
  { id: 13, slug: "la-perra", title: "La perra", author: "Pilar Quintana", publisher: "Random House", year: 2017, country: "CO", pages: 112, genre: "Ficción", collection: "nuevos", price: 42000, stock: 9, color: "#7A5C3E", fg: "#F5F1E8", isbn: "978-84-397-3517-5", format: "Tapa blanda", lang: "Español", weight: 140 },
  { id: 14, slug: "el-ruido-de-las-cosas-al-caer", title: "El ruido de las cosas al caer", author: "Juan Gabriel Vásquez", publisher: "Alfaguara", year: 2011, country: "CO", pages: 308, genre: "Ficción", collection: "ficcion", price: 65000, stock: 5, color: "#A9B8A0", fg: "#0F0F10", isbn: "978-958-758-145-6", format: "Tapa blanda", lang: "Español", weight: 320 },
  { id: 15, slug: "trilogia-de-la-guerra", title: "Trilogía de la guerra", author: "Agustín Fernández Mallo", publisher: "Seix Barral", year: 2018, country: "ES", pages: 504, genre: "Ficción", collection: "ficcion", price: 82000, stock: 3, color: "#3F5A4A", fg: "#F5F1E8", isbn: "978-84-322-3373-2", format: "Tapa blanda", lang: "Español", weight: 540 },
  { id: 16, slug: "crematorio", title: "Crematorio", author: "Rafael Chirbes", publisher: "Anagrama", year: 2007, country: "ES", pages: 416, genre: "Ficción", collection: "ficcion", price: 78000, stock: 4, color: "#1C1815", fg: "#F5F1E8", isbn: "978-84-339-7152-7", format: "Tapa blanda", lang: "Español", weight: 460 },
  { id: 17, slug: "antagonia", title: "Antagonía", author: "Luis Goytisolo", publisher: "Anagrama", year: 1981, country: "ES", pages: 1120, genre: "Ficción", collection: "clasicos", price: 145000, stock: 1, color: "#E0563A", fg: "#F5F1E8", isbn: "978-84-339-7595-2", format: "Tapa dura", lang: "Español", weight: 1200 },
  { id: 18, slug: "poesia-reunida-pizarnik", title: "Poesía reunida", author: "Alejandra Pizarnik", publisher: "Lumen", year: 2016, country: "AR", pages: 528, genre: "Poesía", collection: "poesia", price: 88000, stock: 2, color: "#D9C58A", fg: "#0F0F10", isbn: "978-84-264-0428-4", format: "Tapa dura", lang: "Español", weight: 620 },
  { id: 19, slug: "cronicas-de-la-india", title: "Crónicas desde la India", author: "Martín Caparrós", publisher: "Anagrama", year: 2014, country: "AR", pages: 280, genre: "Crónica", collection: "cronica", price: 62000, stock: 5, color: "#7A5C3E", fg: "#F5F1E8", isbn: "978-84-339-2581-1", format: "Tapa blanda", lang: "Español", weight: 300 },
  { id: 20, slug: "no-derrames-tus-lagrimas", title: "No derrames tus lágrimas", author: "Rafael Chirbes", publisher: "Anagrama", year: 2014, country: "ES", pages: 432, genre: "Ficción", collection: "ficcion", price: 80000, stock: 3, color: "#3F5A4A", fg: "#F5F1E8", isbn: "978-84-339-7918-9", format: "Tapa blanda", lang: "Español", weight: 480 },
]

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

function findAuthor(name) {
  return AUTHORS.find((a) => a.name === name)
}
function findPublisher(name) {
  return PUBLISHERS.find((p) => p.name === name)
}
function slugify(s) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")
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

async function ensureStoreCurrency() {
  const { stores } = await api("/admin/stores")
  const store = stores[0]
  const hasCOP = (store.supported_currencies || []).some((c) => c.currency_code === "cop")
  if (hasCOP) {
    console.log("  ✓ store already supports COP")
    return store
  }
  console.log("→ adding COP to store supported_currencies")
  if (DRY_RUN) return store
  const next = [
    ...store.supported_currencies,
    { currency_code: "cop", is_default: false },
  ]
  await api(`/admin/stores/${store.id}`, {
    method: "POST",
    body: JSON.stringify({ supported_currencies: next }),
  })
  console.log("  ✓ COP added")
  return store
}

async function ensureColombiaRegion() {
  const { regions } = await api("/admin/regions?limit=100")
  let region = regions.find(
    (r) => r.currency_code === "cop" || (r.countries || []).some((c) => c.iso_2 === "co")
  )
  if (region) {
    console.log(`  ✓ Colombia region already exists (${region.id})`)
    return region
  }
  console.log("→ creating Colombia region (COP)")
  if (DRY_RUN) return null
  const created = await api("/admin/regions", {
    method: "POST",
    body: JSON.stringify({
      name: "Colombia",
      currency_code: "cop",
      countries: ["co"],
      payment_providers: ["pp_system_default"],
      automatic_taxes: true,
    }),
  })
  console.log(`  ✓ created region ${created.region.id}`)
  return created.region
}

async function ensureColombiaTaxRegion() {
  const { tax_regions } = await api("/admin/tax-regions?limit=100")
  if (tax_regions.some((tr) => tr.country_code === "co")) {
    console.log("  ✓ tax region for CO already exists")
    return
  }
  console.log("→ creating tax region for CO")
  if (DRY_RUN) return
  await api("/admin/tax-regions", {
    method: "POST",
    body: JSON.stringify({ country_code: "co", provider_id: "tp_system" }),
  })
  console.log("  ✓ tax region created")
}

async function getDefaults() {
  const { sales_channels } = await api("/admin/sales-channels?limit=10")
  const channel = sales_channels.find((s) => s.name === "Default Sales Channel") || sales_channels[0]
  const { shipping_profiles } = await api("/admin/shipping-profiles?limit=10")
  const profile = shipping_profiles[0]
  console.log(`  ✓ sales channel = ${channel.id}, shipping profile = ${profile.id}`)
  return { channel, profile }
}

async function deleteClothing() {
  // Find legacy clothing categories by handle
  const legacyHandles = ["shirts", "sweatshirts", "pants", "merch"]
  const { product_categories } = await api(
    `/admin/product-categories?limit=100&fields=id,handle,name`
  )
  const legacyCats = product_categories.filter((c) => legacyHandles.includes(c.handle))
  if (!legacyCats.length) {
    console.log("  ✓ no legacy clothing categories to delete")
  }

  // Delete legacy products (Medusa Sweatshirt / Shorts / etc.) — match by SKUs
  const { products } = await api(
    `/admin/products?limit=200&fields=id,handle,title`
  )
  const legacyProducts = products.filter((p) =>
    /^(medusa-)?(t-shirt|sweatshirt|sweatpants|shorts)/i.test(p.handle) ||
    /^Medusa /.test(p.title)
  )
  console.log(`→ deleting ${legacyProducts.length} legacy products`)
  for (const p of legacyProducts) {
    if (DRY_RUN) continue
    await api(`/admin/products/${p.id}`, { method: "DELETE" })
    console.log(`  ✓ deleted ${p.handle}`)
  }

  console.log(`→ deleting ${legacyCats.length} legacy categories`)
  for (const c of legacyCats) {
    if (DRY_RUN) continue
    await api(`/admin/product-categories/${c.id}`, { method: "DELETE" })
    console.log(`  ✓ deleted ${c.handle}`)
  }
}

async function ensureCategories() {
  const { product_categories } = await api(
    `/admin/product-categories?limit=100&fields=id,handle,name,metadata`
  )
  const byHandle = new Map(product_categories.map((c) => [c.handle, c]))
  const out = new Map()

  for (const col of COLLECTIONS) {
    const existing = byHandle.get(col.slug)
    if (existing) {
      out.set(col.slug, existing)
      console.log(`  ✓ category ${col.slug} already exists`)
      continue
    }
    console.log(`→ creating category ${col.slug}`)
    if (DRY_RUN) {
      out.set(col.slug, { id: `dry-${col.slug}` })
      continue
    }
    const created = await api("/admin/product-categories", {
      method: "POST",
      body: JSON.stringify({
        name: col.name,
        handle: col.slug,
        is_active: true,
        is_internal: false,
        metadata: { bg: col.bg, fg: col.fg },
      }),
    })
    out.set(col.slug, created.product_category)
    console.log(`  ✓ created ${col.slug} (${created.product_category.id})`)
  }
  return out
}

async function ensureProducts({ channel, profile, categoriesBySlug }) {
  const { products } = await api(
    `/admin/products?limit=200&fields=id,handle`
  )
  const byHandle = new Map(products.map((p) => [p.handle, p]))

  for (const b of BOOKS) {
    const author = findAuthor(b.author)
    const publisher = findPublisher(b.publisher)
    const synopsis = SYNOPSES[b.slug] || DEFAULT_SYN
    const category = categoriesBySlug.get(b.collection)

    const metadata = {
      author: b.author,
      author_slug: slugify(b.author),
      author_bio: author?.bio || null,
      author_country: author?.country || b.country,
      author_born: author?.born || null,
      author_died: author?.died || null,
      publisher: b.publisher,
      publisher_slug: slugify(b.publisher),
      publisher_blurb: publisher?.blurb || null,
      publisher_city: publisher?.city || null,
      publisher_since: publisher?.since || null,
      year: b.year,
      country: b.country,
      pages: b.pages,
      genre: b.genre,
      collection_slug: b.collection,
      isbn: b.isbn,
      format: b.format,
      lang: b.lang,
      weight: b.weight,
      color: b.color,
      fg: b.fg,
      stock_display: b.stock,
    }

    if (byHandle.has(b.slug)) {
      console.log(`  ✓ product ${b.slug} already exists — updating metadata`)
      if (DRY_RUN) continue
      const existing = byHandle.get(b.slug)
      await api(`/admin/products/${existing.id}`, {
        method: "POST",
        body: JSON.stringify({
          title: b.title,
          subtitle: b.author,
          description: synopsis,
          metadata,
        }),
      })
      continue
    }

    console.log(`→ creating product ${b.slug}`)
    if (DRY_RUN) continue
    const created = await api("/admin/products", {
      method: "POST",
      body: JSON.stringify({
        title: b.title,
        subtitle: b.author,
        description: synopsis,
        handle: b.slug,
        status: "published",
        weight: b.weight,
        shipping_profile_id: profile.id,
        sales_channels: [{ id: channel.id }],
        categories: category ? [{ id: category.id }] : [],
        metadata,
        options: [{ title: "Formato", values: [b.format] }],
        variants: [
          {
            title: b.format,
            sku: b.isbn,
            manage_inventory: false,
            options: { Formato: b.format },
            prices: [{ currency_code: "cop", amount: b.price }],
          },
        ],
      }),
    })
    console.log(`  ✓ created ${b.slug} (${created.product.id})`)
  }
}

// ---------- Main ----------

async function main() {
  console.log(`Literaria seed — ${DRY_RUN ? "DRY RUN" : "LIVE"} against ${MEDUSA_URL}`)
  await login()
  await ensureStoreCurrency()
  await ensureColombiaRegion()
  await ensureColombiaTaxRegion()
  await deleteClothing()
  const { channel, profile } = await getDefaults()
  const categoriesBySlug = await ensureCategories()
  await ensureProducts({ channel, profile, categoriesBySlug })
  console.log("\n✓ seed complete")
}

main().catch((err) => {
  console.error("\n✗ seed failed:")
  console.error(err.message || err)
  process.exit(1)
})
