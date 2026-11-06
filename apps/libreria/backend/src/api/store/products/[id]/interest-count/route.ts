import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { productIdParam, publicInterestCounts, requestChannel } from "../../../../../lib/wishlist"

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const productId = productIdParam(req.params.id)
  const counts = await publicInterestCounts(req.scope, requestChannel(req), [productId])
  res.setHeader("Cache-Control", "public, max-age=30")
  res.setHeader("Vary", "x-publishable-api-key")
  res.json({ count: counts[productId] ?? 0 })
}
