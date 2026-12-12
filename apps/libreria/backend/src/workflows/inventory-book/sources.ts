import {
  AkeneoBook,
  CatalogImageReference,
  DirectusAssetReference,
  DirectusBookParties,
} from "./types"
import { traceBookSource } from "./commerce-trace"
import { recoverCatalogRead } from "./source-read-recovery"

type FetchLike = typeof fetch
type AkeneoValue = { data?: unknown; locale?: string | null; scope?: string | null }

const array = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : [])

/** Producto de la API REST de Akeneo; solo se tipan los campos que se leen. */
type AkeneoResource = {
  identifier?: unknown
  enabled?: unknown
  categories?: unknown
  values?: Record<string, unknown>
  [key: string]: unknown
}

/** Libro de Directus (colección books) con sus relaciones expandidas, sin validar. */
type DirectusBookResource = {
  id?: unknown
  title?: string
  page_count?: number
  product_form?: string
  enrichment_status?: string
  contributors?: unknown
  organizations?: unknown
  supporting_resources?: unknown
  [key: string]: unknown
}
type DirectusContributorRow = {
  is_primary?: unknown
  role_code?: string | null
  display_name?: unknown
  biography?: string
  contributor_id?: unknown
}
type DirectusContributor = { id?: unknown; display_name?: unknown; biography?: string; image_file?: unknown }
type DirectusOrganizationRow = { publishing_role?: unknown; name?: unknown; organization_id?: unknown }
type DirectusPendingBookRow = { book_id?: unknown; extraction_status?: string }

function akeneoValues(resource: AkeneoResource, ...codes: string[]): AkeneoValue[] {
  for (const code of codes) {
    const values = resource.values?.[code]
    if (Array.isArray(values) && values.length) return values
  }
  return []
}

function firstString(resource: AkeneoResource, ...codes: string[]): string | undefined {
  const value = akeneoValues(resource, ...codes)[0]?.data
  if (typeof value === "string" && value.trim()) return value.trim()
  return undefined
}

function firstNumber(resource: AkeneoResource, ...codes: string[]): number | undefined {
  const data = akeneoValues(resource, ...codes)[0]?.data
  const value = data && typeof data === "object" && !Array.isArray(data)
    ? (data as { amount?: unknown }).amount
    : data
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) {
    return undefined
  }
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function firstStrings(resource: AkeneoResource, ...codes: string[]): string[] {
  const value = akeneoValues(resource, ...codes)[0]?.data
  if (Array.isArray(value)) {
    return value.filter((entry): entry is string => typeof entry === "string")
  }
  return typeof value === "string" && value ? [value] : []
}

function firstCode(resource: AkeneoResource, ...codes: string[]): string | undefined {
  return firstStrings(resource, ...codes)[0] ?? firstString(resource, ...codes)
}

const languageLabels: Record<string, string> = {
  spa: "Español",
  eng: "Inglés",
  fra: "Francés",
  fre: "Francés",
  deu: "Alemán",
  ger: "Alemán",
  ita: "Italiano",
  por: "Portugués",
}

const productFormLabels: Record<string, string> = {
  BA: "Libro impreso",
  BB: "Libro de tapa dura",
  BC: "Libro de bolsillo",
  EA: "Audio",
  EB: "Libro electrónico",
  EC: "Libro electrónico",
}

function languageLabel(code: string | undefined): string | undefined {
  if (!code) return undefined
  return languageLabels[code.toLowerCase()] ?? code
}

function productFormat(code: string | undefined): string | undefined {
  if (!code) return undefined
  return productFormLabels[code.toUpperCase()] ?? code
}

function publicationYear(date: string | undefined): number | undefined {
  const match = date?.match(/^(\d{4})/)
  const year = Number(match?.[1])
  return Number.isInteger(year) && year > 0 ? year : undefined
}

function normalizeDate(date: string | undefined): string | undefined {
  const value = date?.trim()
  return value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : value
}

function themaGenre(subjects: string[]): string | undefined {
  if (subjects.some((code) => /^DNC/i.test(code))) return "Crónica"
  if (subjects.some((code) => /^F/i.test(code))) return "Ficción"
  if (subjects.some((code) => /^(WN|P|J)/i.test(code))) return "Ensayo"
  return undefined
}

function collectionSlug(genre: string | undefined): string | undefined {
  if (!genre) return undefined
  return genre
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "") || undefined
}

function firstPrice(
  resource: AkeneoResource,
  currencyCode: string,
  ...codes: string[]
): number | undefined {
  const values = akeneoValues(resource, ...codes)[0]?.data
  if (!Array.isArray(values)) return undefined
  const expectedCurrency = currencyCode.toUpperCase()
  const match = values.find((entry) => {
    const price = entry && typeof entry === "object"
      ? (entry as { amount?: unknown; currency?: unknown })
      : null
    return String(price?.currency ?? "").toUpperCase() === expectedCurrency
  }) as { amount?: unknown } | undefined
  const amount = Number(match?.amount)
  return Number.isFinite(amount) && amount > 0 ? amount : undefined
}

function image(url: string | undefined, source: "akeneo" | "directus"): CatalogImageReference | undefined {
  if (!url || !/^https?:\/\//i.test(url)) return undefined
  return { url, source }
}

function directusPublicUrl(): URL | null {
  const value = process.env.DIRECTUS_PUBLIC_URL || process.env.DIRECTUS_URL
  if (!value) return null
  try {
    return new URL(value)
  } catch {
    return null
  }
}

export function isDirectusAssetUrl(value: string | undefined): boolean {
  if (!value) return false
  const publicUrl = directusPublicUrl()
  if (!publicUrl) return false
  try {
    const candidate = new URL(value)
    const basePath = publicUrl.pathname.replace(/\/$/, "")
    return (
      candidate.origin === publicUrl.origin &&
      candidate.pathname.startsWith(`${basePath}/assets/`) &&
      candidate.pathname.length > `${basePath}/assets/`.length
    )
  } catch {
    return false
  }
}

function directusAsset(value: unknown): CatalogImageReference | undefined {
  const record = nestedRecord(value)
  const id = typeof value === "string" ? value : record.id
  if (!id) return undefined
  const publicUrl = directusPublicUrl()
  if (!publicUrl) return undefined
  return {
    url: `${publicUrl.href.replace(/\/$/, "")}/assets/${encodeURIComponent(String(id))}`,
    source: "directus",
    fileId: String(id),
  }
}

function directusSupportingAsset(value: unknown): DirectusAssetReference | undefined {
  const resource = nestedRecord(value)
  const file = nestedRecord(resource.file_id)
  const reference = directusAsset(resource.file_id)
  if (!reference?.fileId || !resource.content_type || !resource.resource_mode) {
    return undefined
  }
  return {
    ...reference,
    source: "directus",
    fileId: reference.fileId,
    contentType: String(resource.content_type),
    resourceMode: String(resource.resource_mode),
    mimeType: typeof file.type === "string" ? file.type : undefined,
  }
}

export function mapAkeneoProduct(resource: AkeneoResource): AkeneoBook {
  const isbn = String(resource.identifier ?? "")
  const coverUrl = firstString(resource, "onix_cover_url", "cover_url")
  const subjects = firstStrings(resource, "onix_thema", "onix_subjects", "subjects")
  const productForm = firstString(resource, "onix_product_form", "product_form")
  const publicationDate = normalizeDate(firstString(resource, "onix_publication_date", "publication_date"))
  const salesTerritory = firstStrings(resource, "onix_sales_territory", "sales_territory")
    .map((code) => code.toUpperCase())
  const genre = firstString(resource, "onix_genre", "genre") ?? themaGenre(subjects)

  return {
    isbn,
    enabled: resource.enabled !== false,
    title: firstString(resource, "onix_title", "label") ?? isbn,
    subtitle: firstString(resource, "onix_subtitle", "subtitle"),
    description: firstString(resource, "onix_description", "description"),
    subjects,
    categories: array<string>(resource.categories),
    cover: isDirectusAssetUrl(coverUrl) ? image(coverUrl, "akeneo") : undefined,
    pageCount: firstNumber(resource, "onix_page_count", "page_count"),
    productForm,
    format: firstString(resource, "onix_format", "format") ?? productFormat(productForm),
    publicationDate,
    year: firstNumber(resource, "onix_year", "year") ?? publicationYear(publicationDate),
    language: languageLabel(firstCode(resource, "onix_language", "language", "lang")),
    country: firstString(resource, "onix_country", "country")?.toUpperCase() ?? salesTerritory[0],
    salesTerritory,
    weight: firstNumber(resource, "onix_weight", "weight"),
    height: firstNumber(resource, "onix_height", "height"),
    width: firstNumber(resource, "onix_width", "width"),
    editionType: firstString(resource, "onix_edition_type", "edition_type"),
    editionNumber: firstNumber(resource, "onix_edition_number", "edition_number"),
    editionStatement: firstString(resource, "onix_edition_statement", "edition_statement"),
    audience: firstString(resource, "onix_audience", "audience"),
    genre,
    collectionSlug: collectionSlug(genre),
    pvpEur: firstPrice(resource, "EUR", "onix_price"),
  }
}

function nestedRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object") return value as Record<string, unknown>
  return {}
}

export function mapDirectusBook(resource: DirectusBookResource): DirectusBookParties | null {
  const contributors = array<DirectusContributorRow>(resource.contributors)
  const organizations = array<DirectusOrganizationRow>(resource.organizations)
  const resources = array<Record<string, unknown>>(resource.supporting_resources)

  const authorRow =
    contributors.find((row) => row.is_primary && row.role_code === "A01") ??
    contributors.find((row) => row.role_code?.startsWith?.("A")) ??
    contributors[0]
  const publisherRow =
    organizations.find((row) => row.publishing_role === "01") ?? organizations[0]

  const contributor = nestedRecord(authorRow?.contributor_id) as DirectusContributor
  const organization = nestedRecord(publisherRow?.organization_id)
  const authorName = contributor.display_name ?? authorRow?.display_name
  const publisherName = organization.name ?? publisherRow?.name
  const authorId = contributor.id ?? authorRow?.contributor_id
  const publisherId = organization.id ?? publisherRow?.organization_id

  if (!authorName || !publisherName || !authorId || !publisherId) return null

  return {
    bookId: String(resource.id),
    enrichmentStatus: resource.enrichment_status,
    title: resource.title,
    pageCount: resource.page_count,
    productForm: resource.product_form,
    assets: resources
      .map(directusSupportingAsset)
      .filter((asset): asset is DirectusAssetReference => Boolean(asset)),
    author: {
      id: String(authorId),
      name: String(authorName),
      biography: authorRow?.biography || contributor.biography || undefined,
      image: directusAsset(contributor.image_file),
    },
    publisher: {
      id: String(publisherId),
      name: String(publisherName),
      logo: directusAsset(organization.logo_file),
    },
  }
}

async function akeneoAccessToken(fetchImpl: FetchLike): Promise<string> {
  const baseUrl = process.env.AKENEO_BASE_URL
  const clientId = process.env.AKENEO_CLIENT_ID
  const clientSecret = process.env.AKENEO_CLIENT_SECRET
  const username = process.env.AKENEO_USERNAME
  const password = process.env.AKENEO_PASSWORD
  if (!baseUrl || !clientId || !clientSecret || !username || !password) {
    throw new Error("Faltan credenciales de lectura de Akeneo.")
  }

  const response = await fetchImpl(`${baseUrl.replace(/\/$/, "")}/api/oauth/v1/token`, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ grant_type: "password", username, password }),
  })
  if (!response.ok) throw new Error(`Akeneo OAuth respondió HTTP ${response.status}.`)
  const body = (await response.json()) as { access_token?: string }
  if (!body.access_token) throw new Error("Akeneo OAuth no devolvió access_token.")
  return body.access_token
}

async function fetchAkeneoBookData(
  isbn: string,
  fetchImpl: FetchLike = fetch
): Promise<AkeneoBook | null> {
  const baseUrl = process.env.AKENEO_BASE_URL
  if (!baseUrl) throw new Error("Falta AKENEO_BASE_URL.")
  const token = await akeneoAccessToken(fetchImpl)
  const response = await fetchImpl(
    `${baseUrl.replace(/\/$/, "")}/api/rest/v1/products/${encodeURIComponent(isbn)}`,
    { headers: { authorization: `Bearer ${token}` } }
  )
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`Akeneo producto respondió HTTP ${response.status}.`)
  return mapAkeneoProduct((await response.json()) as AkeneoResource)
}

async function fetchDirectusBookPartiesData(
  isbn: string,
  fetchImpl: FetchLike = fetch,
  requireEnrichment = false
): Promise<DirectusBookParties | null> {
  const baseUrl = process.env.DIRECTUS_URL
  const token = process.env.DIRECTUS_TOKEN
  if (!baseUrl || !token) throw new Error("Faltan DIRECTUS_URL o DIRECTUS_TOKEN.")

  const query = new URLSearchParams({
    "filter[isbn13][_eq]": isbn,
    limit: "1",
    fields: [
      "id",
      "isbn13",
      "title",
      "page_count",
      "product_form",
      "contributors.role_code",
      "contributors.is_primary",
      "contributors.biography",
      "contributors.contributor_id.id",
      "contributors.contributor_id.display_name",
      "contributors.contributor_id.image_file",
      "organizations.publishing_role",
      "organizations.organization_id.id",
      "organizations.organization_id.name",
      "organizations.organization_id.logo_file",
      "supporting_resources.content_type",
      "supporting_resources.resource_mode",
      "supporting_resources.file_format",
      "supporting_resources.file_id.id",
      "supporting_resources.file_id.type",
    ].join(","),
  })
  const response = await fetchImpl(`${baseUrl.replace(/\/$/, "")}/items/books?${query}`, {
    headers: { authorization: `Bearer ${token}` },
  })
  if (!response.ok) throw new Error(`Directus libros respondió HTTP ${response.status}.`)
  const body = (await response.json()) as { data?: DirectusBookResource[] }
  const resource = body.data?.[0]
  if (resource && requireEnrichment) {
    const pendingQuery = new URLSearchParams({
      "filter[isbn13][_eq]": isbn, fields: "extraction_status,book_id", limit: "1",
    })
    const pending = await fetchImpl(`${baseUrl.replace(/\/$/, "")}/items/pending_books?${pendingQuery}`, {
      headers: { authorization: `Bearer ${token}` },
    })
    if (!pending.ok) throw new Error(`Directus extracción respondió HTTP ${pending.status}.`)
    const row = ((await pending.json()) as { data?: DirectusPendingBookRow[] }).data?.[0]
    resource.enrichment_status = row?.book_id === resource.id ? row!.extraction_status : "pending"
  }
  return resource ? mapDirectusBook(resource) : null
}

export function fetchAkeneoBook(isbn: string, fetchImpl: FetchLike = fetch): Promise<AkeneoBook | null> {
  return traceBookSource("source.akeneo", isbn, () => recoverCatalogRead("source.akeneo", isbn, () => fetchAkeneoBookData(isbn, fetchImpl)))
}

export function fetchDirectusBookParties(isbn: string, fetchImpl: FetchLike = fetch, requireEnrichment = false): Promise<DirectusBookParties | null> {
  return traceBookSource("source.directus", isbn, () => recoverCatalogRead("source.directus", isbn, () => fetchDirectusBookPartiesData(isbn, fetchImpl, requireEnrichment)))
}

export function determineCatalogStatus(input: {
  akeneo: AkeneoBook | null
  directus: DirectusBookParties | null
  hasCopPrice: boolean
  requirePublisherEnrichment?: boolean
  inventoryCover?: boolean
}): "awaiting_sources" | "awaiting_price" | "ready" {
  if (input.inventoryCover) {
    const a = input.akeneo
    if (!a || !input.directus || !a.title || a.title === a.isbn || !a.description?.trim()) return "awaiting_sources"
    return input.hasCopPrice ? "ready" : "awaiting_price"
  }
  if (input.requirePublisherEnrichment) {
    const a = input.akeneo, d = input.directus
    const cover = d?.assets.find(x => x.contentType === "01" && x.resourceMode === "03" && x.mimeType?.startsWith("image/"))
    if (!a || !d || !a.enabled || d.enrichmentStatus !== "completed" ||
        !a.title || a.title === a.isbn || a.title !== d.title ||
        !a.description?.replace(/<[^>]*>/g, "").trim() ||
        !(Number(a.pageCount) > 0) || a.pageCount !== d.pageCount ||
        !a.productForm || a.productForm !== d.productForm || !a.publicationDate ||
        !a.cover || !cover || a.cover.url !== cover.url || !isDirectusAssetUrl(a.cover.url)) {
      return "awaiting_sources"
    }
    return input.hasCopPrice ? "ready" : "awaiting_price"
  }
  const assetFor = (contentType: string, resourceMode: string, mime: RegExp) =>
    input.directus?.assets.find(
      (asset) =>
        asset.contentType === contentType &&
        asset.resourceMode === resourceMode &&
        Boolean(asset.mimeType && mime.test(asset.mimeType))
    )
  const cover = assetFor("01", "03", /^image\//)
  const authorPhoto = assetFor("04", "03", /^image\//)
  const publisherLogo = assetFor("09", "03", /^image\//)
  const sample = assetFor("15", "04", /^application\/pdf$/)
  const requiredFiles = new Set(
    [cover, authorPhoto, publisherLogo, sample]
      .map((asset) => asset?.fileId)
      .filter((fileId): fileId is string => Boolean(fileId))
  )
  if (
    !input.akeneo ||
    !input.directus ||
    !input.akeneo.cover ||
    !input.akeneo.title ||
    input.akeneo.title === input.akeneo.isbn ||
    !input.akeneo.subtitle ||
    !input.akeneo.description ||
    input.akeneo.subjects.length === 0 ||
    !isDirectusAssetUrl(input.akeneo.cover.url) ||
    !cover ||
    input.akeneo.cover.url !== cover.url ||
    !authorPhoto ||
    input.directus.author.image?.fileId !== authorPhoto.fileId ||
    !publisherLogo ||
    input.directus.publisher.logo?.fileId !== publisherLogo.fileId ||
    !sample ||
    requiredFiles.size !== 4
  ) {
    return "awaiting_sources"
  }
  return input.hasCopPrice ? "ready" : "awaiting_price"
}
