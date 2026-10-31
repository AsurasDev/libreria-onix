import { bookSlug } from "./book-url"
import { HttpTypes } from "@medusajs/types"
import type { Book } from "../data/books"
import type { ReportedBookOrigin } from "@lib/data/products"

const COVER_PALETTE = [
  { color: "#E0563A", fg: "#0F0F10" },
  { color: "#D9C58A", fg: "#0F0F10" },
  { color: "#A9B8A0", fg: "#0F0F10" },
  { color: "#3F5A4A", fg: "#F5F1E8" },
  { color: "#7A5C3E", fg: "#F5F1E8" },
  { color: "#1C1815", fg: "#F5F1E8" },
  { color: "#F5F1E8", fg: "#0F0F10" },
  { color: "#0F0F10", fg: "#F5F1E8" },
]

const hashColor = (s: string) => {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return COVER_PALETTE[Math.abs(h) % COVER_PALETTE.length]
}

const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === "string" ? parseInt(v, 10) : (v as number)
  return Number.isFinite(n) ? (n as number) : fallback
}

const str = (v: unknown, fallback = ""): string =>
  typeof v === "string" && v.length > 0 ? v : fallback

const validCopVariants = (p: HttpTypes.StoreProduct) =>
  p.variants?.filter((variant) => {
    const amount = Number(variant.calculated_price?.calculated_amount)
    const currency = variant.calculated_price?.currency_code?.toLowerCase()
    return Number.isFinite(amount) && amount > 0 && currency === "cop"
  }) ?? []

const validCopVariant = (p: HttpTypes.StoreProduct) => {
  const variants = validCopVariants(p)
  return variants.find(v => v.metadata?.supply_type === "local" && Number(v.inventory_quantity) > 0)
    ?? variants.find(v => v.metadata?.supply_type !== "local" && (v.allow_backorder || Number(v.inventory_quantity) > 0))
    ?? variants[0]
}

const STAGES = ["evaluacion", "camino", "local"] as const
type Stage = (typeof STAGES)[number]

/**
 * Origin exactly as the backend reports it (`book_origin`, from GET
 * /store/book-origins). Nothing is recalculated here: without that report the
 * origin and stage are unknown, so no tag is shown and no interest is offered.
 */
export function bookOriginFromProduct(p: HttpTypes.StoreProduct): Pick<Book, "origin" | "importStage" | "interestAllowed"> {
  const reported = (p as { book_origin?: ReportedBookOrigin | null }).book_origin
  if (!reported || typeof reported !== "object") return { origin: null, importStage: null, interestAllowed: false }
  const origin = reported.origin === "local" || reported.origin === "import" ? reported.origin : null
  const stage = STAGES.includes(reported.stage as Stage) ? reported.stage as Stage : null
  return { origin, importStage: stage, interestAllowed: reported.interest === true }
}

export function isPublicCatalogProduct(p: HttpTypes.StoreProduct): boolean {
  const meta = (p.metadata ?? {}) as Record<string, unknown>
  return meta.catalog_sync_status === "ready" && Boolean(validCopVariant(p))
}

/**
 * Unknown bibliographic data (author, publisher, genre, country, format) is an
 * empty string, 0 for numbers; the UI omits those values instead of rendering a
 * placeholder, linking to it or filtering by it.
 */
export function productToBook(p: HttpTypes.StoreProduct): Book {
  const meta = (p.metadata ?? {}) as Record<string, unknown>
  const variant = validCopVariant(p)
  if (meta.catalog_sync_status !== "ready") {
    throw new Error(`Product ${p.id} is not ready for the public catalog`)
  }
  if (!variant) {
    throw new Error(`Product ${p.id} has no valid COP price`)
  }

  const fallback = hashColor(p.id)

  const calculated =
    (variant?.calculated_price?.calculated_amount as number | undefined) ?? 0
  const original =
    (variant?.calculated_price?.original_amount as number | undefined) ?? 0

  return {
    id: p.id,
    slug: bookSlug({ title: p.title, author: meta.author, isbn: str(meta.isbn, variant?.sku ?? ""), handle: p.handle }),
    title: p.title ?? "",
    subtitle: p.subtitle ?? undefined,
    author: str(meta.author),
    publisher: str(meta.publisher),
    year: num(meta.year, 0),
    country: str(meta.country),
    pages: num(meta.pages, 0),
    genre: str(meta.genre),
    collection: str(meta.collection_slug),
    price: calculated,
    originalPriceReference: variant.metadata?.supply_type === "local" ? undefined : meta.erpnext_original_price_reference as Book["originalPriceReference"],
    supplyType: variant.metadata?.supply_type === "local" ? "local" : "supplier",
    supplyOptions: validCopVariants(p).map(v => ({ variantId: v.id, supplyType: v.metadata?.supply_type === "local" ? "local" : "supplier",
      originalPriceReference: v.metadata?.supply_type === "local" ? undefined : meta.erpnext_original_price_reference as Book["originalPriceReference"],
      price: Number(v.calculated_price!.calculated_amount), stock: Math.max(0, num(v.inventory_quantity)),
      allowBackorder: v.metadata?.supply_type === "local" ? false : v.allow_backorder === true,
      leadDays: num(meta.erpnext_lead_days), supplyOrigin: meta.erpnext_supply_origin === "import" ? "import" : meta.erpnext_supply_origin === "domestic" ? "domestic" : "unknown" })),
    ...(original > calculated ? { oldPrice: original } : {}),
    stock: Math.max(0, num(variant?.inventory_quantity, 0)),
    allowBackorder: variant.metadata?.supply_type === "local" ? false : variant?.allow_backorder === true,
    leadDays: num(meta.erpnext_lead_days, 0),
    supplyOrigin: meta.erpnext_supply_origin === "import" ? "import" : meta.erpnext_supply_origin === "domestic" ? "domestic" : "unknown",
    ...bookOriginFromProduct(p),
    color: str(meta.color, fallback.color),
    fg: str(meta.fg, fallback.fg),
    isbn: str(meta.isbn, variant?.sku ?? ""),
    format: str(meta.format),
    lang: str(meta.lang, "Español"),
    weight: num(meta.weight, p.weight ?? 0),
    variantId: variant?.id ?? undefined,
    description: p.description ?? undefined,
    subjects: Array.isArray(meta.subjects)
      ? meta.subjects.filter((value): value is string => typeof value === "string")
      : [],
    used: meta.book_condition === "used",
    conditionDescription: str(meta.condition_description),
    imageUrls: p.images?.map(image => image.url) ?? [],
    coverUrl: p.thumbnail ?? undefined,
    height: num(meta.height, 0),
    width: num(meta.width, 0),
    edition: str(meta.edition_statement),
    audience: str(meta.audience),
    territories: Array.isArray(meta.sales_territory)
      ? meta.sales_territory.filter((value): value is string => typeof value === "string")
      : [],
  }
}
