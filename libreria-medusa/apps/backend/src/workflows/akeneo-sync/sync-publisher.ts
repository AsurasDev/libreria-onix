import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createProductCategoriesWorkflow,
  updateProductCategoriesWorkflow,
} from "@medusajs/medusa/core-flows"
import { findCategoryByAkeneoCode } from "./find-by-akeneo-code"

const PUBLISHER_PARENT_HANDLE = "editoriales"
const publisherAkeneoCode = (code: string) => `publisher:${code}`

export function publisherHandle(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
}

async function getOrCreatePublisherParentCategory(
  container: MedusaContainer
): Promise<string> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = (await query.graph({
    entity: "product_category",
    fields: ["id", "handle"],
    filters: { handle: PUBLISHER_PARENT_HANDLE },
  })) as { data: { id: string; handle: string }[] }

  if (data[0]) return data[0].id

  const { result } = await createProductCategoriesWorkflow(container).run({
    input: {
      product_categories: [
        {
          name: "Editoriales",
          handle: PUBLISHER_PARENT_HANDLE,
          is_active: true,
        },
      ],
    },
  })
  return result[0].id
}

async function findPublisherByHandle(
  container: MedusaContainer,
  handle: string
): Promise<{ id: string; metadata: Record<string, unknown> | null } | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = (await query.graph({
    entity: "product_category",
    fields: ["id", "handle", "metadata", "parent_category.handle"],
    filters: { handle },
  })) as {
    data: {
      id: string
      handle: string
      metadata: Record<string, unknown> | null
      parent_category?: { handle?: string }
    }[]
  }

  const category = data.find(
    (candidate) => candidate.parent_category?.handle === PUBLISHER_PARENT_HANDLE
  )
  return category
    ? { id: category.id, metadata: category.metadata }
    : null
}

export async function syncPublisherCategory(
  container: MedusaContainer,
  code: string,
  name: string,
  logo?: string
): Promise<string> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const parentId = await getOrCreatePublisherParentCategory(container)
  const handle = publisherHandle(name) || publisherHandle(code)
  const correlationCode = publisherAkeneoCode(code)

  const correlated = await findCategoryByAkeneoCode(container, correlationCode)
  const byHandle = correlated ? null : await findPublisherByHandle(container, handle)
  const existing = correlated ?? byHandle
  const metadata = {
    ...(existing?.metadata ?? {}),
    akeneo_code: correlationCode,
    publisher_code: code,
    entity_type: "publisher",
    ...(logo ? { logo } : {}),
  }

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
        },
      },
    })
    logger.info(`[akeneo-sync] Updated publisher category ${code}.`)
    return existing.id
  }

  const { result } = await createProductCategoriesWorkflow(container).run({
    input: {
      product_categories: [
        {
          name,
          handle,
          parent_category_id: parentId,
          is_active: true,
          metadata,
        },
      ],
    },
  })
  logger.info(`[akeneo-sync] Created publisher category ${code}.`)
  return result[0].id
}
