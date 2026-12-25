import type { HttpTypes } from "@medusajs/types"

type LineItem = Pick<HttpTypes.StoreCartLineItem, "variant_title"> & {
  product?: { metadata?: Record<string, unknown> | null } | null
}

/** "por Autor · Formato · 280 pp" from the product's bibliographic metadata; the variant title otherwise. */
export const bookLineMeta = (item: LineItem) => {
  const meta = (item.product?.metadata ?? {}) as Record<string, unknown>
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "")
  const pages = Number(meta.pages)
  const parts = [
    text(meta.author) ? `por ${text(meta.author)}` : "",
    text(meta.format),
    Number.isFinite(pages) && pages > 0 ? `${Math.round(pages)} pp` : "",
  ].filter(Boolean)
  return parts.length ? parts.join(" · ") : item.variant_title ?? ""
}
