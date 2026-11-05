import { MedusaContainer } from "@medusajs/framework"
import type { RemoteQueryFilters } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createProductCategoriesWorkflow,
  updateProductCategoriesWorkflow,
} from "@medusajs/medusa/core-flows"
import { DirectusParty, DirectusPublisher } from "./types"
import {
  authorCategoryData,
  partySlug,
  publisherCategoryData,
} from "./party-category-data"

const AUTHOR_PARENT = "autores"
const PUBLISHER_PARENT = "editoriales"

async function parentCategory(
  container: MedusaContainer,
  handle: string,
  name: string
): Promise<string> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = (await query.graph({
    entity: "product_category",
    fields: ["id"],
    filters: { handle },
  })) as { data: { id: string }[] }
  if (data[0]) return data[0].id

  const { result } = await createProductCategoriesWorkflow(container).run({
    input: { product_categories: [{ name, handle, is_active: true }] },
  })
  return result[0].id
}

async function findDirectusCategory(
  container: MedusaContainer,
  entity: "author" | "publisher",
  id: string
): Promise<{ id: string; metadata: Record<string, unknown> | null } | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = (await query.graph({
    entity: "product_category",
    fields: ["id", "metadata"],
    filters: {
      metadata: { directus_id: id, entity_type: entity },
    } as unknown as RemoteQueryFilters<"product_category">,
  })) as { data: { id: string; metadata: Record<string, unknown> | null }[] }
  return data[0] ?? null
}

async function findCategoryByHandle(
  container: MedusaContainer,
  parentHandle: string,
  handle: string
): Promise<{ id: string; metadata: Record<string, unknown> | null } | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = (await query.graph({
    entity: "product_category",
    fields: ["id", "metadata", "parent_category.handle"],
    filters: { handle },
  })) as {
    data: Array<{
      id: string
      metadata: Record<string, unknown> | null
      parent_category?: { handle?: string }
    }>
  }
  const category = data.find(
    (candidate) => candidate.parent_category?.handle === parentHandle
  )
  return category ? { id: category.id, metadata: category.metadata } : null
}

export async function syncDirectusAuthor(
  container: MedusaContainer,
  author: DirectusParty
): Promise<string> {
  const parentId = await parentCategory(container, AUTHOR_PARENT, "Autores")
  const handle = partySlug(author.name) || `autor-${author.id}`
  const existing =
    (await findDirectusCategory(container, "author", author.id)) ??
    (await findCategoryByHandle(container, AUTHOR_PARENT, handle))
  const update = authorCategoryData(author, parentId, existing?.metadata ?? {})

  if (existing) {
    await updateProductCategoriesWorkflow(container).run({
      input: { selector: { id: existing.id }, update },
    })
    return existing.id
  }

  const { result } = await createProductCategoriesWorkflow(container).run({
    input: { product_categories: [update] },
  })
  return result[0].id
}

export async function syncDirectusPublisher(
  container: MedusaContainer,
  publisher: DirectusPublisher
): Promise<string> {
  const parentId = await parentCategory(container, PUBLISHER_PARENT, "Editoriales")
  const handle = partySlug(publisher.name) || `editorial-${publisher.id}`
  const existing =
    (await findDirectusCategory(container, "publisher", publisher.id)) ??
    (await findCategoryByHandle(container, PUBLISHER_PARENT, handle))
  const update = publisherCategoryData(
    publisher,
    parentId,
    existing?.metadata ?? {}
  )

  if (existing) {
    await updateProductCategoriesWorkflow(container).run({
      input: { selector: { id: existing.id }, update },
    })
    return existing.id
  }

  const { result } = await createProductCategoriesWorkflow(container).run({
    input: { product_categories: [update] },
  })
  return result[0].id
}
