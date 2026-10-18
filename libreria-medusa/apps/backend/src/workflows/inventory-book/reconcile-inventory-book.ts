import { MedusaContainer } from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  acquireLockStep,
  createProductsWorkflow,
  releaseLockStep,
  updateProductVariantsWorkflow,
  updateProductsWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { requireIsbn13, shouldWriteCatalogSyncError } from "./isbn"
import {
  determineCatalogStatus,
  fetchAkeneoBook,
  fetchDirectusBookParties,
} from "./sources"
import {
  hasPostInitializationColombiaCopPrice,
  inventoryLinksToDismiss,
  retainedCategoryIds,
  hasErpAvailability,
} from "./reconcile-policy"
import { syncDirectusAuthor, syncDirectusPublisher } from "./sync-directus-parties"
import {
  convertCurrencyAmount,
  findCurrencyEquivalence,
} from "../../modules/currency-equivalence/rates"
import {
  CatalogSyncStatus,
  ReconcileInventoryBookInput,
  ReconcileInventoryBookResult,
} from "./types"

type InventoryItem = { id: string; sku: string | null; metadata?: Record<string, unknown> | null }
type ExistingBook = {
  productId: string
  variantId: string
  metadata: Record<string, unknown>
  categories: Array<{
    id: string
    parentHandle?: string
    entityType?: string
  }>
  hasCopPrice: boolean
  inventoryItemIds: string[]
  managesInventory: boolean
}

async function inventoryItem(container: MedusaContainer, id: string): Promise<InventoryItem> {
  const service = container.resolve(Modules.INVENTORY) as any
  return service.retrieveInventoryItem(id)
}

async function markInventoryError(
  container: MedusaContainer,
  item: InventoryItem,
  reason: string
): Promise<void> {
  if (!shouldWriteCatalogSyncError(item.metadata, reason)) return
  const service = container.resolve(Modules.INVENTORY) as any
  await service.updateInventoryItems({
    id: item.id,
    metadata: {
      ...(item.metadata ?? {}),
      catalog_sync_status: "error",
      catalog_sync_error: reason,
    },
  })
}

async function findBookBySku(
  container: MedusaContainer,
  isbn: string
): Promise<ExistingBook | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = (await query.graph({
    entity: "product_variant",
    fields: [
      "id",
      "sku",
      "manage_inventory",
      "prices.amount",
      "prices.currency_code",
      "prices.created_at",
      "prices.updated_at",
      "prices.price_rules.attribute",
      "prices.price_rules.value",
      "inventory_items.inventory.id",
      "product.id",
      "product.metadata",
      "product.categories.id",
      "product.categories.metadata",
      "product.categories.parent_category.handle",
    ],
    filters: { sku: isbn },
  })) as {
    data: Array<{
      id: string
      manage_inventory: boolean
      prices?: Array<{
        amount?: number | string | null
        currency_code?: string | null
        created_at?: string | Date | null
        updated_at?: string | Date | null
        price_rules?: Array<{ attribute?: string | null; value?: string | null }>
      }>
      inventory_items?: Array<{ inventory?: { id: string } }>
      product?: {
        id: string
        metadata?: Record<string, unknown> | null
        categories?: Array<{
          id: string
          metadata?: Record<string, unknown> | null
          parent_category?: { handle?: string }
        }>
      }
    }>
  }
  const variant = data[0]
  if (!variant?.product) return null
  const { data: colombiaRegions } = (await query.graph({
    entity: "region",
    fields: ["id", "currency_code", "countries.iso_2"],
    filters: {},
  })) as {
    data: Array<{
      id: string
      currency_code?: string | null
      countries?: Array<{ iso_2?: string | null }>
    }>
  }
  const colombiaRegionIds = colombiaRegions
    .filter(
      (region) =>
        region.currency_code?.toLowerCase() === "cop" &&
        region.countries?.some((country) => country.iso_2?.toLowerCase() === "co")
    )
    .map((region) => region.id)

  return {
    productId: variant.product.id,
    variantId: variant.id,
    metadata: variant.product.metadata ?? {},
    categories:
      variant.product.categories?.map((category) => ({
        id: category.id,
        parentHandle: category.parent_category?.handle,
        entityType:
          typeof category.metadata?.entity_type === "string"
            ? category.metadata.entity_type
            : undefined,
      })) ?? [],
    hasCopPrice: hasPostInitializationColombiaCopPrice({
      prices: (variant.prices ?? []).map((price) => ({
        amount: price.amount,
        currencyCode: price.currency_code,
        createdAt: price.created_at,
        updatedAt: price.updated_at,
        rules: price.price_rules,
      })),
      catalogInitializedAt: variant.product.metadata?.catalog_initialized_at,
      colombiaRegionIds,
    }),
    inventoryItemIds:
      variant.inventory_items
        ?.map((link) => link.inventory?.id)
        .filter((id): id is string => Boolean(id)) ?? [],
    managesInventory: variant.manage_inventory,
  }
}

async function waitForConcurrentPlaceholder(
  container: MedusaContainer,
  isbn: string
): Promise<ExistingBook | null> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const existing = await findBookBySku(container, isbn)
    if (existing) return existing
    await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1)))
  }
  return null
}

async function waitForExclusiveInventoryLink(
  container: MedusaContainer,
  isbn: string,
  inventoryItemId: string
): Promise<ExistingBook | null> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const existing = await findBookBySku(container, isbn)
    if (
      existing?.inventoryItemIds.length === 1 &&
      existing.inventoryItemIds[0] === inventoryItemId
    ) {
      return existing
    }
    await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1)))
  }
  return null
}

async function ensureInventoryLink(
  container: MedusaContainer,
  existing: ExistingBook,
  inventoryItemId: string,
  isbn: string
): Promise<void> {
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const staleIds = inventoryLinksToDismiss(
    existing.inventoryItemIds,
    inventoryItemId
  )
  if (staleIds.length) {
    const inventory = container.resolve(Modules.INVENTORY) as any
    const levels = await inventory.listInventoryLevels(
      { inventory_item_id: staleIds },
      { take: 10_000 }
    )
    if (levels.some((level: { reserved_quantity?: number }) => Number(level.reserved_quantity) > 0)) {
      throw new Error(
        `No se puede retirar el enlace legacy de ${isbn}: conserva reservas activas.`
      )
    }
  }
  if (!existing.inventoryItemIds.includes(inventoryItemId)) {
    try {
      await link.create({
        [Modules.PRODUCT]: { variant_id: existing.variantId },
        [Modules.INVENTORY]: { inventory_item_id: inventoryItemId },
        data: { required_quantity: 1 },
      })
      existing.inventoryItemIds.push(inventoryItemId)
    } catch (error) {
      // The inventory-created subscriber and a manual reconciliation may converge
      // here. Treat a link created by the other execution as success.
      const refreshed = await waitForConcurrentPlaceholder(container, isbn)
      if (!refreshed?.inventoryItemIds.includes(inventoryItemId)) throw error
      existing.inventoryItemIds = refreshed.inventoryItemIds
    }
  }

  if (staleIds.length) {
    await link.dismiss(
      staleIds.map((staleInventoryItemId) => ({
        [Modules.PRODUCT]: { variant_id: existing.variantId },
        [Modules.INVENTORY]: { inventory_item_id: staleInventoryItemId },
      }))
    )
  }

  const refreshed = await waitForExclusiveInventoryLink(
    container,
    isbn,
    inventoryItemId
  )
  if (!refreshed) {
    throw new Error(
      `La variante ${existing.variantId} no quedó enlazada exclusivamente al inventory item ${inventoryItemId}.`
    )
  }
  existing.inventoryItemIds = refreshed.inventoryItemIds
}

async function defaults(container: MedusaContainer): Promise<{
  salesChannelId: string
  shippingProfileId: string
}> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const [
    { data: stores },
    { data: profiles },
    { data: regions },
    { data: locations },
  ] = (await Promise.all([
    query.graph({
      entity: "store",
      fields: [
        "id",
        "default_sales_channel_id",
        "default_region_id",
        "default_location_id",
      ],
      filters: {},
    }),
    query.graph({
      entity: "shipping_profile",
      fields: ["id", "name", "type"],
      filters: {},
    }),
    query.graph({
      entity: "region",
      fields: ["id", "currency_code", "countries.iso_2"],
      filters: {},
    }),
    query.graph({
      entity: "stock_location",
      fields: ["id", "name", "address.country_code"],
      filters: {},
    }),
  ])) as [
    {
      data: Array<{
        id: string
        default_sales_channel_id?: string | null
        default_region_id?: string | null
        default_location_id?: string | null
      }>
    },
    { data: Array<{ id: string; name?: string; type?: string }> },
    {
      data: Array<{
        id: string
        currency_code?: string | null
        countries?: Array<{ iso_2?: string | null }>
      }>
    },
    {
      data: Array<{
        id: string
        name?: string
        address?: { country_code?: string | null }
      }>
    },
  ]
  const store = stores[0]
  const colombiaRegion = regions.find(
    (region) =>
      region.currency_code?.toLowerCase() === "cop" &&
      region.countries?.some((country) => country.iso_2?.toLowerCase() === "co")
  )
  const colombiaLocation = locations.find(
    (location) =>
      location.name === "warehouse-co" &&
      location.address?.country_code?.toLowerCase() === "co"
  )
  const profile =
    profiles.find((candidate) => candidate.type === "default") ??
    profiles.find((candidate) => candidate.name?.toLowerCase() === "libros") ??
    (profiles.length === 1 ? profiles[0] : undefined)
  if (
    !store?.default_sales_channel_id ||
    !colombiaRegion ||
    !colombiaLocation ||
    store.default_region_id !== colombiaRegion.id ||
    store.default_location_id !== colombiaLocation.id ||
    !profile
  ) {
    throw new Error(
      "Medusa no tiene defaults consistentes para sales channel, región, bodega y shipping profile de Colombia."
    )
  }
  return {
    salesChannelId: store.default_sales_channel_id,
    shippingProfileId: profile.id,
  }
}

async function ensurePlaceholder(
  container: MedusaContainer,
  item: InventoryItem,
  isbn: string
): Promise<ExistingBook> {
  const existing = await findBookBySku(container, isbn)
  if (existing) {
    await ensureInventoryLink(container, existing, item.id, isbn)
    if (!existing.managesInventory) {
      await updateProductVariantsWorkflow(container).run({
        input: {
          product_variants: [
            { id: existing.variantId, manage_inventory: true },
          ],
        },
      })
      existing.managesInventory = true
    }
    return existing
  }

  const config = await defaults(container)
  const initializedAt = new Date().toISOString()
  let result
  try {
    ;({ result } = await createProductsWorkflow(container).run({
      input: {
        products: [
          {
            title: isbn,
            description: isbn,
            handle: isbn,
            status: ProductStatus.DRAFT,
            shipping_profile_id: config.shippingProfileId,
            sales_channels: [{ id: config.salesChannelId }],
            metadata: {
              isbn,
              akeneo_code: isbn,
              inventory_item_id: item.id,
              catalog_sync_status: "pending",
              catalog_initialized_at: initializedAt,
            },
            options: [{ title: "Formato", values: ["Libro"] }],
            variants: [
              {
                title: isbn,
                sku: isbn,
                manage_inventory: true,
                options: { Formato: "Libro" },
                inventory_items: [{ inventory_item_id: item.id, required_quantity: 1 }],
              },
            ],
          },
        ],
      },
    }))
  } catch (error) {
    // Medusa can surface workflow failures as plain objects rather than Error
    // instances. The only safe convergence signal is that the other execution
    // has committed the unique SKU/handle, irrespective of the error shape.
    const concurrent = await waitForConcurrentPlaceholder(container, isbn)
    if (!concurrent) throw error
    await ensureInventoryLink(container, concurrent, item.id, isbn)
    return concurrent
  }
  const product = result[0]
  return {
    productId: product.id,
    variantId: product.variants![0].id,
    metadata: (product.metadata ?? {}) as Record<string, unknown>,
    categories: [],
    hasCopPrice: false,
    inventoryItemIds: [item.id],
    managesInventory: true,
  }
}

async function setStatus(
  container: MedusaContainer,
  book: ExistingBook,
  status: CatalogSyncStatus,
  reason?: string
): Promise<void> {
  await updateProductsWorkflow(container).run({
    input: {
      products: [
        {
          id: book.productId,
          status: ProductStatus.DRAFT,
          metadata: {
            ...book.metadata,
            catalog_sync_status: status,
            catalog_sync_error: reason ?? null,
            catalog_initialized_at:
              typeof book.metadata.catalog_initialized_at === "string"
                ? book.metadata.catalog_initialized_at
                : new Date().toISOString(),
            catalog_sync_updated_at: new Date().toISOString(),
          },
        },
      ],
    },
  })
}

async function executeReconcileInventoryBook(
  container: MedusaContainer,
  input: ReconcileInventoryBookInput
): Promise<ReconcileInventoryBookResult> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const item = await inventoryItem(container, input.inventoryItemId)
  let isbn: string
  try {
    isbn = requireIsbn13(item.sku)
  } catch (error) {
    const reason = error instanceof Error ? error.message : "ISBN inválido."
    await markInventoryError(container, item, reason)
    logger.error(`[inventory-book] ${reason}`)
    return { inventoryItemId: item.id, status: "error", reason }
  }

  const placeholder = await ensurePlaceholder(container, item, isbn)
  const erpManaged = Boolean(item.metadata?.erpnext_item_code)
  const requirePublisherEnrichment = item.metadata?.erpnext_metadata_workflow === "publisher"
  let akeneo
  let directus
  try {
    ;[akeneo, directus] = await Promise.all([
      fetchAkeneoBook(isbn),
      fetchDirectusBookParties(isbn, fetch, requirePublisherEnrichment),
    ])
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Fuentes no disponibles."
    await setStatus(container, placeholder, "awaiting_sources", reason)
    logger.warn(`[inventory-book] ${isbn}: ${reason}`)
    return {
      isbn,
      inventoryItemId: item.id,
      productId: placeholder.productId,
      variantId: placeholder.variantId,
      status: "awaiting_sources",
      reason,
    }
  }

  let status: CatalogSyncStatus = determineCatalogStatus({
    akeneo,
    directus,
    hasCopPrice: false,
    requirePublisherEnrichment,
  })
  if (status === "awaiting_sources" || !akeneo || !directus || !akeneo.cover) {
    const reason = "Akeneo, Directus o la referencia de portada aún no están completos."
    await setStatus(container, placeholder, status, reason)
    return {
      isbn,
      inventoryItemId: item.id,
      productId: placeholder.productId,
      variantId: placeholder.variantId,
      status,
      reason,
    }
  }

  const erpPrice = Number(item.metadata?.erpnext_price_cop)
  const equivalence = erpManaged ? null : await findCurrencyEquivalence(container, "EUR", "COP")
  if (erpManaged ? !(erpPrice > 0 && item.metadata?.erpnext_price_approval) : (!akeneo.pvpEur || !equivalence)) {
    const reason = erpManaged ? "ERPNext no tiene un precio aprobado vigente." : "Falta PVP EUR o equivalencia EUR/COP."
    await setStatus(container, placeholder, "awaiting_price", reason)
    return { isbn, inventoryItemId: item.id, productId: placeholder.productId,
      variantId: placeholder.variantId, status: "awaiting_price", reason }
  }
  if (erpManaged && !hasErpAvailability(item.metadata ?? {})) {
    const reason = "ERPNext no confirma existencias ni disponibilidad bajo demanda con plazo de entrega."
    await setStatus(container, placeholder, "awaiting_availability", reason)
    return { isbn, inventoryItemId: item.id, productId: placeholder.productId,
      variantId: placeholder.variantId, status: "awaiting_availability", reason }
  }
  const salePriceCop = erpManaged ? erpPrice : convertCurrencyAmount(akeneo.pvpEur!, equivalence!.rate)
  await updateProductVariantsWorkflow(container).run({
    input: {
      product_variants: [
        {
          id: placeholder.variantId,
          prices: [{ amount: salePriceCop, currency_code: "cop" }],
          ...(erpManaged ? { manage_inventory: true, allow_backorder:
            item.metadata?.erpnext_mode !== "stock" && item.metadata?.erpnext_supplier_available === true } : {}),
        },
      ],
    },
  })
  status = "ready"

  const [authorCategoryId, publisherCategoryId] = await Promise.all([
    syncDirectusAuthor(container, directus.author),
    syncDirectusPublisher(container, directus.publisher),
  ])
  const categoryIds = [...new Set([
    ...retainedCategoryIds(placeholder.categories),
    authorCategoryId,
    publisherCategoryId,
  ])]
  const metadata = {
    ...placeholder.metadata,
    isbn,
    akeneo_code: isbn,
    directus_book_id: directus.bookId,
    inventory_item_id: item.id,
    author: directus.author.name,
    author_directus_id: directus.author.id,
    publisher: directus.publisher.name,
    publisher_directus_id: directus.publisher.id,
    directus_assets: directus.assets.map((asset) => asset.url),
    subjects: akeneo.subjects,
    genre: akeneo.genre,
    collection_slug: akeneo.collectionSlug,
    pvp_eur: akeneo.pvpEur,
    pvp_currency: "EUR",
    currency_equivalence_id: equivalence?.id ?? null,
    eur_cop_rate: equivalence?.rate ?? null,
    sale_price_cop: salePriceCop,
    price_source: erpManaged ? "ERPNext: precio aprobado" : `PVP EUR × ${equivalence!.source}`,
    erpnext_item_code: item.metadata?.erpnext_item_code ?? null,
    erpnext_mode: item.metadata?.erpnext_mode ?? null,
    erpnext_lead_days: item.metadata?.erpnext_lead_days ?? null,
    erpnext_supply_origin: item.metadata?.erpnext_supply_origin ?? "unknown",
    erpnext_original_price_reference: item.metadata?.erpnext_original_price_reference ?? null,
    erpnext_price_approval: item.metadata?.erpnext_price_approval ?? null,
    pages: akeneo.pageCount,
    year: akeneo.year,
    country: akeneo.country,
    product_form: akeneo.productForm,
    format: akeneo.format,
    language: akeneo.language,
    lang: akeneo.language,
    publication_date: akeneo.publicationDate,
    sales_territory: akeneo.salesTerritory,
    weight: akeneo.weight,
    height: akeneo.height,
    width: akeneo.width,
    edition_type: akeneo.editionType,
    edition_number: akeneo.editionNumber,
    edition_statement: akeneo.editionStatement,
    audience: akeneo.audience,
    cover_source: akeneo.cover.source,
    catalog_sync_status: status,
    catalog_sync_error: null,
    catalog_initialized_at:
      typeof placeholder.metadata.catalog_initialized_at === "string"
        ? placeholder.metadata.catalog_initialized_at
        : new Date().toISOString(),
    catalog_sync_updated_at: new Date().toISOString(),
  }

  await updateProductsWorkflow(container).run({
    input: {
      products: [
        {
          id: placeholder.productId,
          title: akeneo.title,
          subtitle: akeneo.subtitle ?? null,
          description: akeneo.description ?? isbn,
          handle: isbn,
          thumbnail: akeneo.cover.url,
          images: [{ url: akeneo.cover.url }],
          category_ids: categoryIds,
          status:
            status === "ready" && akeneo.enabled
              ? ProductStatus.PUBLISHED
              : ProductStatus.DRAFT,
          metadata,
        },
      ],
    },
  })
  logger.info(`[inventory-book] ${isbn}: ${status}.`)
  return {
    isbn,
    inventoryItemId: item.id,
    productId: placeholder.productId,
    variantId: placeholder.variantId,
    status,
  }
}

export async function reconcileInventoryBook(
  container: MedusaContainer,
  input: ReconcileInventoryBookInput
): Promise<ReconcileInventoryBookResult> {
  try {
    return await executeReconcileInventoryBook(container, input)
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Fallo inesperado al conciliar el libro."
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
    let item: InventoryItem | null = null
    try {
      item = await inventoryItem(container, input.inventoryItemId)
      await markInventoryError(container, item, reason)
      const isbn = requireIsbn13(item.sku)
      const existing = await findBookBySku(container, isbn)
      if (existing) await setStatus(container, existing, "error", reason)
      logger.error(`[inventory-book] ${isbn}: ${reason}`)
      return {
        isbn,
        inventoryItemId: item.id,
        productId: existing?.productId,
        variantId: existing?.variantId,
        status: "error",
        reason,
      }
    } catch (recordError) {
      logger.error(
        `[inventory-book] ${input.inventoryItemId}: ${reason}; no se pudo persistir el error: ${
          recordError instanceof Error ? recordError.message : String(recordError)
        }`
      )
      return {
        inventoryItemId: item?.id ?? input.inventoryItemId,
        status: "error",
        reason,
      }
    }
  }
}

const reconcileInventoryBookStep = createStep(
  "reconcile-inventory-book-step",
  async (input: ReconcileInventoryBookInput, { container }) =>
    new StepResponse(await reconcileInventoryBook(container, input))
)

export const reconcileInventoryBookWorkflow = createWorkflow(
  "reconcile-inventory-book-workflow",
  (input: ReconcileInventoryBookInput) => {
    acquireLockStep({
      key: input.inventoryItemId,
      timeout: 60,
      ttl: 180,
    })
    const result = reconcileInventoryBookStep(input)
    releaseLockStep({ key: input.inventoryItemId })
    return new WorkflowResponse(result)
  }
)

export default reconcileInventoryBookWorkflow
