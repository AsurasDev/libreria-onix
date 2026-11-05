import { MedusaContainer } from "@medusajs/framework"
import type { RemoteQueryFilters } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

// Correlación idempotente entre registros de Akeneo y Medusa vía metadata.akeneo_code
// (data-model.md § "Identidad y correlación de registros entre Akeneo y Medusa").
// Evita duplicar productos/categorías cuando el mismo evento se recibe más de una vez.

export async function findProductByAkeneoCode(
  container: MedusaContainer,
  akeneoCode: string
): Promise<{
  id: string
  title: string
  metadata: Record<string, unknown> | null
} | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = (await query.graph({
    entity: "product",
    fields: ["id", "title", "metadata"],
    // `metadata` filtering is supported at runtime by query.graph but not part of the
    // generated strict filter type for this entity — cast justified (Constitución § II).
    filters: { metadata: { akeneo_code: akeneoCode } } as unknown as RemoteQueryFilters<"product">,
  })) as {
    data: {
      id: string
      title: string
      metadata: Record<string, unknown> | null
    }[]
  }

  return data[0] ?? null
}

export async function findCategoryByAkeneoCode(
  container: MedusaContainer,
  akeneoCode: string
): Promise<{ id: string; metadata: Record<string, unknown> | null } | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = (await query.graph({
    entity: "product_category",
    fields: ["id", "metadata"],
    // `metadata` filtering is supported at runtime by query.graph but not part of the
    // generated strict filter type for this entity — cast justified (Constitución § II).
    filters: { metadata: { akeneo_code: akeneoCode } } as unknown as RemoteQueryFilters<"product_category">,
  })) as { data: { id: string; metadata: Record<string, unknown> }[] }

  return data[0]
    ? { id: data[0].id, metadata: data[0].metadata ?? null }
    : null
}
