import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createProductCategoriesWorkflow,
  updateProductCategoriesWorkflow,
} from "@medusajs/medusa/core-flows"
import { findCategoryByAkeneoCode } from "./find-by-akeneo-code"
import { retryUntilDependencyResolved } from "./retry-until-dependency"
import { AkeneoCategoryResource } from "./types"

// Sincroniza una categoría (género/taxonomía) de Akeneo hacia Product Category de Medusa
// (FR-002). El padre se resuelve por metadata.akeneo_code, con reintento (FR-011) si el
// padre aún no ha sido sincronizado.

export async function syncCategory(
  container: MedusaContainer,
  resource: AkeneoCategoryResource
): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const name = resource.labels?.es ?? resource.labels?.en ?? resource.code

  let parentCategoryId: string | undefined
  if (resource.parent) {
    const parent = await retryUntilDependencyResolved(
      () => findCategoryByAkeneoCode(container, resource.parent as string),
      `category parent ${resource.parent}`
    )
    parentCategoryId = parent.id
  }

  const metadata = { akeneo_code: resource.code }
  const existing = await findCategoryByAkeneoCode(container, resource.code)

  if (existing) {
    await updateProductCategoriesWorkflow(container).run({
      input: {
        selector: { id: existing.id },
        update: {
          name,
          metadata,
          ...(parentCategoryId ? { parent_category_id: parentCategoryId } : {}),
        },
      },
    })
    logger.info(`[akeneo-sync] Updated category ${resource.code}.`)
    return
  }

  await createProductCategoriesWorkflow(container).run({
    input: {
      product_categories: [
        {
          name,
          handle: resource.code,
          is_active: true,
          metadata,
          ...(parentCategoryId ? { parent_category_id: parentCategoryId } : {}),
        },
      ],
    },
  })
  logger.info(`[akeneo-sync] Created category ${resource.code}.`)
}

// FR-008: despublicar la categoría sin borrarla.
export async function unpublishCategory(
  container: MedusaContainer,
  akeneoCode: string
): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const existing = await findCategoryByAkeneoCode(container, akeneoCode)

  if (!existing) {
    logger.warn(
      `[akeneo-sync] Tried to unpublish unknown category ${akeneoCode}; skipped.`
    )
    return
  }

  await updateProductCategoriesWorkflow(container).run({
    input: {
      selector: { id: existing.id },
      update: { is_active: false },
    },
  })
  logger.info(`[akeneo-sync] Unpublished category ${akeneoCode}.`)
}
