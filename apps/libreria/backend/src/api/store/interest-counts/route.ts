import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { productIdParam, publicInterestCounts, requestChannel } from "../../../lib/wishlist"

/** GET ?product_id=a&product_id=b (100 at most) → { counts: { a: 3, b: 0 } } */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const raw = req.query.product_id
  const ids = [...new Set((Array.isArray(raw) ? raw : raw === undefined ? [] : [raw]).map(productIdParam))]
  if (ids.length > 100) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Consulta como máximo 100 libros.")
  const counts = await publicInterestCounts(req.scope, requestChannel(req), ids)
  res.setHeader("Cache-Control", "public, max-age=30")
  res.setHeader("Vary", "x-publishable-api-key")
  res.json({ counts })
}
