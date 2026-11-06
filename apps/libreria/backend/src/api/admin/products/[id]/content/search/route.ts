import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { contentInteger, productContentBookId, searchBookContent } from "../../../../../../lib/book-content"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const limit = contentInteger(req.query.limit, 10, 20, 1)
  const offset = contentInteger(req.query.offset, 0, 10000)
  const bookId = await productContentBookId(req.scope, req.params.id)
  res.setHeader("Cache-Control", "no-store")
  res.json(await searchBookContent(req.query.q as string, { bookId, limit, offset }))
}
