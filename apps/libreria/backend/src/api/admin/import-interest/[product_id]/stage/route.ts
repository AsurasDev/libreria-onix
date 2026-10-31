import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { IMPORT_STAGES, type ImportStage } from "../../../../../modules/wishlist/models/book-import-stage"
import { setImportStageWorkflow } from "../../../../../workflows/set-import-stage"
import { productIdParam } from "../../../../../lib/wishlist"

/** Moving a book to "local" e-mails the readers who asked to be told. */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const stage = (req.body as { stage?: unknown } | undefined)?.stage
  if (!(IMPORT_STAGES as readonly unknown[]).includes(stage)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Etapa inválida: evaluacion, camino o local.")
  const { result } = await setImportStageWorkflow(req.scope).run({ input: {
    product_id: productIdParam(req.params.product_id), stage: stage as ImportStage, updated_by: req.auth_context?.actor_id ?? null,
  } })
  res.setHeader("Cache-Control", "private, no-store")
  res.json({ stage: result })
}
