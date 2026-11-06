import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { contentInteger, readBookContent } from "../../../../lib/book-content"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!/^[a-f0-9-]{36}$/i.test(req.params.id)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Identificador de libro inválido.")
  const offset = contentInteger(req.query.offset, 0, 100000000)
  const limit = contentInteger(req.query.limit, 10000, 50000, 1)
  res.setHeader("Cache-Control", "no-store")
  res.json(await readBookContent(req.params.id, offset, limit))
}
