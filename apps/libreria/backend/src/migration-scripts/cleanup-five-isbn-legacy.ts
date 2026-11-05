import { MedusaContainer } from "@medusajs/framework"
import type { IInventoryService, IPricingModuleService } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  updateProductsWorkflow,
  updateProductVariantsWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  assertLegacyCatalogCleanupAuthorized,
  LEGACY_CATALOG_ISBNS,
} from "../lib/legacy-catalog-cleanup"
import { assertColombiaMigrationOrders } from "../lib/colombia-commerce"
import { inventoryLinksToDismiss } from "../workflows/inventory-book"
import colombiaOnlyCommerce from "./colombia-only-commerce"

type LegacyVariant = {
  id: string
  sku?: string | null
  manage_inventory?: boolean
  prices?: Array<{ id: string }>
  inventory_items?: Array<{ inventory?: { id: string } }>
  product?: {
    id: string
    metadata?: Record<string, unknown> | null
    variants?: Array<{ id: string }>
  }
}

async function activeOrderCount(container: MedusaContainer): Promise<number> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = (await query.graph({
    entity: "order",
    fields: ["id"],
    filters: {},
    pagination: { take: 1 },
  })) as { data: Array<{ id: string }> }
  return data.length
}

async function legacyVariants(container: MedusaContainer): Promise<LegacyVariant[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = (await query.graph({
    entity: "product_variant",
    fields: [
      "id",
      "sku",
      "manage_inventory",
      "prices.id",
      "inventory_items.inventory.id",
      "product.id",
      "product.metadata",
      "product.variants.id",
    ],
    filters: {},
    pagination: { take: 10_000 },
  })) as { data: LegacyVariant[] }
  return data.filter((variant) =>
    LEGACY_CATALOG_ISBNS.includes(
      variant.sku as (typeof LEGACY_CATALOG_ISBNS)[number]
    )
  )
}

async function assertLegacyCatalogIsUnambiguous(
  container: MedusaContainer,
  variants: LegacyVariant[]
): Promise<void> {
  const inventory: IInventoryService = container.resolve(Modules.INVENTORY)
  for (const isbn of LEGACY_CATALOG_ISBNS) {
    const matches = variants.filter((variant) => variant.sku === isbn)
    if (matches.length > 1) {
      throw new Error(
        `Cleanup cancelado: ${isbn} está asociado a ${matches.length} variantes.`
      )
    }
    if ((matches[0]?.product?.variants?.length ?? 0) > 1) {
      throw new Error(
        `Cleanup cancelado: el producto ${isbn} tiene más de una variante.`
      )
    }
    const items = await inventory.listInventoryItems({ sku: isbn }, { take: 10 })
    if (items.length > 1) {
      throw new Error(
        `Cleanup cancelado: ${isbn} tiene ${items.length} inventory items activos.`
      )
    }
    if (items[0] && matches[0]) {
      const linkedIds =
        matches[0].inventory_items
          ?.map((entry) => entry.inventory?.id)
          .filter((id): id is string => Boolean(id)) ?? []
      const staleIds = inventoryLinksToDismiss(linkedIds, items[0].id)
      if (staleIds.length) {
        const levels = await inventory.listInventoryLevels(
          { inventory_item_id: staleIds },
          { take: 10_000 }
        )
        if (
          levels.some(
            (level: { reserved_quantity?: number }) =>
              Number(level.reserved_quantity) > 0
          )
        ) {
          throw new Error(
            `Cleanup cancelado: ${isbn} conserva reservas en un inventory item legacy.`
          )
        }
      }
    }
  }
}

/**
 * Adopta de forma explícita los cinco ISBN de la demo anterior sin borrar
 * inventory items ni niveles. Retira precios legacy, fuerza draft y deja cada
 * variante enlazada exclusivamente al inventory item cuyo SKU es el ISBN.
 *
 * Requiere respaldo identificado, confirmación exacta y orders=0. No se ejecuta
 * durante el arranque normal.
 */
export default async function cleanupFiveIsbnLegacy({
  container,
}: {
  container: MedusaContainer
}) {
  assertLegacyCatalogCleanupAuthorized({
    confirmation: process.env.LEGACY_CATALOG_CLEANUP_CONFIRM,
    backupReference: process.env.LEGACY_CATALOG_BACKUP_REFERENCE,
  })
  assertColombiaMigrationOrders(await activeOrderCount(container))

  // Valida el alcance antes de que la consolidación comercial haga cambios.
  await assertLegacyCatalogIsUnambiguous(
    container,
    await legacyVariants(container)
  )

  await colombiaOnlyCommerce({ container })

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const inventory: IInventoryService = container.resolve(Modules.INVENTORY)
  const pricing: IPricingModuleService = container.resolve(Modules.PRICING)
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const variants = await legacyVariants(container)
  await assertLegacyCatalogIsUnambiguous(container, variants)

  // La comprobación se repite inmediatamente antes de retirar precios/enlaces.
  assertColombiaMigrationOrders(await activeOrderCount(container))

  const cleanedAt = new Date().toISOString()
  for (const isbn of LEGACY_CATALOG_ISBNS) {
    const variant = variants.find((candidate) => candidate.sku === isbn)
    const [item] = await inventory.listInventoryItems({ sku: isbn }, { take: 1 })
    if (item) {
      await inventory.updateInventoryItems({
        id: item.id,
        sku: isbn,
        title: isbn,
        description: isbn,
      })
    }
    if (!variant?.product) {
      logger.info(
        `[legacy-cleanup] ${isbn}: inventario normalizado; no había producto legacy.`
      )
      continue
    }

    const priceIds = (variant.prices ?? []).map((price) => price.id)
    if (priceIds.length) await pricing.removePrices(priceIds)

    if (item) {
      const linkedIds =
        variant.inventory_items
          ?.map((entry) => entry.inventory?.id)
          .filter((id): id is string => Boolean(id)) ?? []
      if (!linkedIds.includes(item.id)) {
        await link.create({
          [Modules.PRODUCT]: { variant_id: variant.id },
          [Modules.INVENTORY]: { inventory_item_id: item.id },
          data: { required_quantity: 1 },
        })
      }
      const staleIds = inventoryLinksToDismiss(linkedIds, item.id)
      if (staleIds.length) {
        await link.dismiss(
          staleIds.map((inventoryItemId) => ({
            [Modules.PRODUCT]: { variant_id: variant.id },
            [Modules.INVENTORY]: { inventory_item_id: inventoryItemId },
          }))
        )
      }
      if (!variant.manage_inventory) {
        await updateProductVariantsWorkflow(container).run({
          input: {
            product_variants: [{ id: variant.id, manage_inventory: true }],
          },
        })
      }
      const { data: refreshedVariants } = (await query.graph({
        entity: "product_variant",
        fields: ["inventory_items.inventory.id"],
        filters: { id: variant.id },
      })) as {
        data: Array<{
          inventory_items?: Array<{ inventory?: { id: string } }>
        }>
      }
      const refreshedIds =
        refreshedVariants[0]?.inventory_items
          ?.map((entry) => entry.inventory?.id)
          .filter((id): id is string => Boolean(id)) ?? []
      if (refreshedIds.length !== 1 || refreshedIds[0] !== item.id) {
        throw new Error(
          `Cleanup detenido: la variante ${variant.id} no quedó enlazada exclusivamente a ${item.id}.`
        )
      }
    }

    await updateProductsWorkflow(container).run({
      input: {
        products: [
          {
            id: variant.product.id,
            status: ProductStatus.DRAFT,
            metadata: {
              ...(variant.product.metadata ?? {}),
              isbn,
              akeneo_code: isbn,
              inventory_item_id: item?.id ?? null,
              catalog_initialized_at: cleanedAt,
              catalog_sync_status: item ? "pending" : "awaiting_sources",
              catalog_sync_error: null,
              legacy_catalog_cleanup: {
                version: 1,
                completed_at: cleanedAt,
                backup_reference: process.env.LEGACY_CATALOG_BACKUP_REFERENCE,
              },
            },
          },
        ],
      },
    })
    logger.info(
      `[legacy-cleanup] ${isbn}: draft, precios retirados y enlace de inventario normalizado.`
    )
  }
}
