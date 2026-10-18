import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { contentInteger, productContentBookId, readBookContent } from "../../../../../lib/book-content"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const offset = contentInteger(req.query.offset, 0, 100000000)
  const limit = contentInteger(req.query.limit, 10000, 50000, 1)
  const bookId = await productContentBookId(req.scope, req.params.id)
  res.setHeader("Cache-Control", "no-store")
  res.json(await readBookContent(bookId, offset, limit))
}
