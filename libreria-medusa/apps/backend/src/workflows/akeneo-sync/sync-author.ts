import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createProductCategoriesWorkflow,
  updateProductCategoriesWorkflow,
} from "@medusajs/medusa/core-flows"
import { findCategoryByAkeneoCode } from "./find-by-akeneo-code"
import { AkeneoAuthorResource } from "./types"

// Sincroniza un Autor (Reference Entity de Akeneo) hacia una Product Category de Medusa
// bajo el padre "Autores" — preserva el mapeo Autor → Product Category de la Constitución
// § IV, reutilizando la lógica de creación de categoría de autor de la feature 008
// (apps/backend/src/migration-scripts/authors-categories-migration.ts).

const AUTHOR_PARENT_HANDLE = "autores"

function authorHandle(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
}

function firstValue(values?: { data: string }[]): string | undefined {
  return values?.[0]?.data
}

async function getOrCreateAuthorParentCategory(
  container: MedusaContainer
): Promise<string> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = (await query.graph({
    entity: "product_category",
    fields: ["id", "handle"],
    filters: { handle: AUTHOR_PARENT_HANDLE },
  })) as { data: { id: string; handle: string }[] }

  if (data[0]) {
    return data[0].id
  }

  const { result } = await createProductCategoriesWorkflow(container).run({
    input: {
      product_categories: [
        { name: "Autores", handle: AUTHOR_PARENT_HANDLE, is_active: true },
      ],
    },
  })
  return result[0].id
}

export async function syncAuthor(
  container: MedusaContainer,
  resource: AkeneoAuthorResource
): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const parentId = await getOrCreateAuthorParentCategory(container)

  const name = resource.labels?.es ?? resource.labels?.en ?? resource.code
  const handle = authorHandle(name) || authorHandle(resource.code)
  const metadata = {
    akeneo_code: resource.code,
    country: firstValue(resource.values?.country),
    born: firstValue(resource.values?.born),
    died: firstValue(resource.values?.died),
    bio: firstValue(resource.values?.bio),
    image: firstValue(resource.values?.photo),
  }
  const thumbnail = firstValue(resource.values?.photo)

  const existing = await findCategoryByAkeneoCode(container, resource.code)

  if (existing) {
    await updateProductCategoriesWorkflow(container).run({
      input: {
        selector: { id: existing.id },
        update: {
          name,
          handle,
          parent_category_id: parentId,
          is_active: true,
          metadata,
          ...(thumbnail ? { thumbnail } : {}),
        },
      },
    })
    logger.info(`[akeneo-sync] Updated author category ${resource.code}.`)
    return
  }

  await createProductCategoriesWorkflow(container).run({
    input: {
      product_categories: [
        {
          name,
          handle,
          parent_category_id: parentId,
          is_active: true,
          metadata,
          ...(thumbnail ? { thumbnail } : {}),
        },
      ],
    },
  })
  logger.info(`[akeneo-sync] Created author category ${resource.code}.`)
}

// FR-008: despublicar la categoría de autor sin borrarla (preserva productos asociados).
export async function unpublishAuthor(
  container: MedusaContainer,
  akeneoCode: string
): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const existing = await findCategoryByAkeneoCode(container, akeneoCode)

  if (!existing) {
    logger.warn(
      `[akeneo-sync] Tried to unpublish unknown author category ${akeneoCode}; skipped.`
    )
    return
  }

  await updateProductCategoriesWorkflow(container).run({
    input: {
      selector: { id: existing.id },
      update: { is_active: false },
    },
  })
  logger.info(`[akeneo-sync] Unpublished author category ${akeneoCode}.`)
}
