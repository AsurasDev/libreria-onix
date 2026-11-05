import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { IMPORT_STAGES } from "../../../modules/wishlist/models/book-import-stage"

type InterestRow = {
  product_id: string
  stage?: string | null
  stage_updated_at?: Date | string | null
  interested_customers?: string | number | null
  with_notify?: string | number | null
  pending_notify?: string | number | null
  latest_interest?: Date | string | null
}

type InterestProduct = {
  id: string
  title: string
  metadata?: Record<string, unknown> | null
  sales_channels?: Array<{ id: string; name: string }> | null
}

/**
 * Imported books with readers' interest or an import stage, most wanted first.
 * Each store has its own product per ISBN, so every row is already one store's demand.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const offset = Number(req.query.offset ?? 0)
  if (!Number.isSafeInteger(offset) || offset < 0) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Página inválida.")
  const stage = req.query.stage
  if (stage !== undefined && stage !== "none" && !(IMPORT_STAGES as readonly unknown[]).includes(stage)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Etapa inválida.")
  const db = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const interest = db("wishlist_item as i").join("wishlist as w", "w.id", "i.wishlist_id")
    .whereNull("i.deleted_at").whereNull("w.deleted_at").where("i.type", "interest")
    .select("i.product_id").countDistinct("w.customer_id as interested_customers")
    .select(db.raw(`count(distinct w.customer_id) filter (where i.notify) as with_notify`))
    .select(db.raw(`count(distinct w.customer_id) filter (where i.notify and i.notified_at is null) as pending_notify`))
    .max("i.created_at as latest_interest").groupBy("i.product_id")
  const products = db("wishlist_item").whereNull("deleted_at").where("type", "interest").select("product_id")
    .union(db("book_import_stage").whereNull("deleted_at").select("product_id"))
  const rows = await db.from(products.as("p"))
    .leftJoin(interest.as("c"), "c.product_id", "p.product_id")
    .leftJoin("book_import_stage as s", function () { this.on("s.product_id", "p.product_id").andOnNull("s.deleted_at") })
    .modify(builder => {
      if (stage === "none") builder.whereNull("s.stage")
      else if (stage) builder.where("s.stage", stage as string)
    })
    .select("p.product_id", "s.stage", "s.updated_at as stage_updated_at", "c.interested_customers", "c.with_notify", "c.pending_notify", "c.latest_interest")
    .orderByRaw(`coalesce(c.interested_customers, 0) desc, c.latest_interest desc nulls last, p.product_id`)
    .limit(100).offset(offset)
  const ids = rows.map((row: InterestRow) => row.product_id)
  const { data } = ids.length ? await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product", fields: ["id", "title", "metadata", "sales_channels.id", "sales_channels.name"], filters: { id: ids },
  }) : { data: [] }
  res.setHeader("Cache-Control", "private, no-store")
  res.json({ rows: rows.map((row: InterestRow) => {
    const product = (data as InterestProduct[]).find((p) => p.id === row.product_id)
    return { product_id: row.product_id, stage: row.stage ?? null, stage_updated_at: row.stage_updated_at ?? null,
      interested_customers: Number(row.interested_customers ?? 0), with_notify: Number(row.with_notify ?? 0),
      pending_notify: Number(row.pending_notify ?? 0), latest_interest: row.latest_interest ?? null,
      product: product ? { id: product.id, title: product.title, isbn: product.metadata?.isbn ?? null, supply_origin: product.metadata?.erpnext_supply_origin ?? null,
        sales_channels: (product.sales_channels ?? []).filter(Boolean).map((c) => ({ id: c.id, name: c.name })) } : null }
  }), offset, limit: 100 })
}
