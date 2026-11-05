import { MedusaContainer } from "@medusajs/framework"
import type { RemoteQueryFilters } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, ProductStatus } from "@medusajs/framework/utils"
import {
  deleteProductsWorkflow,
  updateProductsWorkflow,
} from "@medusajs/medusa/core-flows"
import { AkeneoProductResource } from "./types"

/**
 * Retirada de forma deliberada. Akeneo ya no crea ni actualiza productos,
 * variantes, precios o inventario en Medusa. La única entrada válida es un
 * inventory item nativo, conciliado después por ISBN.
 */
export async function syncProduct(
  _container: MedusaContainer,
  _resource: AkeneoProductResource
): Promise<never> {
  throw new Error(
    "La sincronización Akeneo → Medusa fue retirada: el inventario nativo es la única entrada autorizada."
  )
}

// Los eventos de baja solo despublican un producto existente. Nunca crean
// catálogo, copian precios ni alteran inventario.
export async function unpublishProduct(
  container: MedusaContainer,
  akeneoCode: string
): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "product", fields: ["id", "title", "metadata"],
    filters: { metadata: { akeneo_code: akeneoCode } } as unknown as RemoteQueryFilters<"product">, pagination: { take: 10000 } })
  for (const existing of data) {
    const e2eRunId = existing.metadata?.e2e_run_id
    const isE2EProduct =
      typeof e2eRunId === "string" &&
      e2eRunId.startsWith("pw-rwy-") &&
      existing.title.startsWith("PW-RWY-")

    if (isE2EProduct) {
      await deleteProductsWorkflow(container).run({
        input: { ids: [existing.id] },
      })
      logger.info(`[akeneo-sync] Deleted E2E product ${akeneoCode}.`)
      continue
    }

    await updateProductsWorkflow(container).run({
      input: {
        products: [{ id: existing.id, status: ProductStatus.DRAFT }],
      },
    })
    logger.info(`[akeneo-sync] Unpublished product ${akeneoCode}.`)
  }
}
