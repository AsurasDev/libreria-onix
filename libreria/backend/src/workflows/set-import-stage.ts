import { createStep, StepResponse, createWorkflow, WorkflowResponse, transform } from "@medusajs/framework/workflows-sdk"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import WishlistModuleService from "../modules/wishlist/service"
import { WISHLIST_MODULE } from "../modules/wishlist"
import type { ImportStage } from "../modules/wishlist/models/book-import-stage"
import { IMPORT_STAGE_CHANGED_EVENT } from "../lib/wishlist"
type Input = { product_id: string; stage: ImportStage; updated_by?: string | null }

const upsertStage = createStep("upsert-book-import-stage", async (input: Input, { container }) => {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({ entity: "product", fields: ["id", "metadata"], filters: { id: input.product_id } })
  if (!data[0]) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Libro no encontrado.")
  if (data[0].metadata?.erpnext_supply_origin !== "import") throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Solo los libros importados tienen etapa de importación.")
  const service: WishlistModuleService = container.resolve(WISHLIST_MODULE)
  const values = { stage: input.stage, updated_by: input.updated_by ?? null }
  let [existing] = await service.listBookImportStages({ product_id: input.product_id })
  if (!existing) {
    try { return new StepResponse(await service.createBookImportStages({ product_id: input.product_id, ...values })) }
    catch (error) {
      // A concurrent first stage wins the unique index; apply ours on top of it.
      ;[existing] = await service.listBookImportStages({ product_id: input.product_id })
      if (!existing) throw error
    }
  }
  return new StepResponse(await service.updateBookImportStages({ id: existing.id, ...values }))
})

/** Emits on every save: the arrival subscriber is level-triggered and sends each reader one e-mail per arming. */
export const setImportStageWorkflow = createWorkflow("set-book-import-stage", (input: Input) => {
  const stage = upsertStage(input)
  emitEventStep({ eventName: IMPORT_STAGE_CHANGED_EVENT, data: transform({ stage }, ({ stage }) => ({ product_id: stage.product_id, stage: stage.stage })) })
  return new WorkflowResponse(stage)
})
