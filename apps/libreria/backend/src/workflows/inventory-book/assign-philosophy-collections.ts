import type { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows"
import { CollectionProduct, planPhilosophyCollections } from "./philosophy-collections"

/**
 * Carga de las colecciones de filosofía en los productos de Filosófica que ya
 * existen (#65). La ejecuta una persona, nunca un agente:
 *
 *   npx medusa exec ./src/workflows/inventory-book/assign-philosophy-collections.ts
 *   npx medusa exec ./src/workflows/inventory-book/assign-philosophy-collections.ts apply
 *
 * Sin `apply` solo muestra el plan. Con `apply` escribe `metadata.collection_slug`
 * y conserva el resto de los metadatos. Los productos nuevos o reconciliados no
 * necesitan esta carga: el reconciliador ya aplica la misma regla.
 * Rollback: el plan muestra el valor anterior (`from`) de cada producto.
 */
export default async function assignPhilosophyCollections({ container, args = [] }: {
  container: MedusaContainer
  args?: string[]
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const apply = args.includes("apply")
  const { data } = (await query.graph({
    entity: "product",
    fields: ["id", "handle", "metadata"],
    filters: {},
    pagination: { take: 10_000 },
  })) as { data: CollectionProduct[] }
  const plan = planPhilosophyCollections(data)
  const byId = new Map(data.map((product) => [product.id, product]))

  logger.info(`[colecciones] ${apply ? "Aplicando" : "Simulación (añade apply para escribir)"}: ` +
    `${plan.checked} productos de Filosófica, ${plan.changes.length} cambios.`)
  logger.info(`[colecciones] Totales: ${JSON.stringify(plan.totals)}`)
  for (const change of plan.changes) {
    logger.info(`[colecciones] ${change.handle ?? change.id}: ${change.from ?? "—"} → ${change.to ?? "—"}`)
  }
  if (!apply || !plan.changes.length) return plan

  await updateProductsWorkflow(container).run({
    input: {
      products: plan.changes.map((change) => ({
        id: change.id,
        metadata: { ...(byId.get(change.id)?.metadata ?? {}), collection_slug: change.to },
      })),
    },
  })
  logger.info(`[colecciones] ${plan.changes.length} productos actualizados.`)
  return plan
}
