import { model } from "@medusajs/framework/utils"
export const IMPORT_STAGES = ["evaluacion", "camino", "local"] as const
export type ImportStage = (typeof IMPORT_STAGES)[number]
/**
 * Import progress lives here instead of product.metadata: catalogue
 * reconciliation rewrites metadata from an older snapshot. Each store has its
 * own product per ISBN, so a stage per product is already a stage per store.
 */
export const BookImportStage = model.define("book_import_stage", {
  id: model.id().primaryKey(),
  product_id: model.text(),
  stage: model.enum([...IMPORT_STAGES]),
  updated_by: model.text().nullable(),
}).indexes([{ name: "IDX_book_import_stage_product_unique", on: ["product_id"], unique: true, where: "deleted_at IS NULL" }])
