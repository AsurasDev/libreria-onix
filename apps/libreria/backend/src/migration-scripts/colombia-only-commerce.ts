import { MedusaContainer } from "@medusajs/framework"
import type {
  IFulfillmentModuleService,
  IInventoryService,
  IPricingModuleService,
} from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  ModuleRegistrationName,
  Modules,
} from "@medusajs/framework/utils"
import {
  createInventoryLevelsWorkflow,
  createRegionsWorkflow,
  createShippingOptionsWorkflow,
  createStockLocationsWorkflow,
  createTaxRegionsWorkflow,
  deleteFulfillmentSetsWorkflow,
  deleteInventoryLevelsWorkflow,
  deleteRegionsWorkflow,
  deleteServiceZonesWorkflow,
  deleteShippingOptionsWorkflow,
  deleteStockLocationsWorkflow,
  deleteTaxRegionsWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateInventoryLevelsWorkflow,
  updateRegionsWorkflow,
  updateStockLocationsWorkflow,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  assertColombiaMigrationOrders,
  assertColombiaOnlySnapshot,
  assertColombiaStoreDefaults,
  ColombiaInventoryLevel,
  ColombiaStockMigrationPlan,
  COLOMBIA_COMMERCE,
  isColombiaStockMigrationPlan,
  resumeOrBuildColombiaStockMigrationPlan,
} from "../lib/colombia-commerce"

const { countryCode, currencyCode, regionName, warehouseCity, warehouseCode } =
  COLOMBIA_COMMERCE

const STOCK_MIGRATION_KEY = "colombia_stock_migration"

async function listAllInventoryLevels(
  inventory: IInventoryService
): Promise<ColombiaInventoryLevel[]> {
  const result: ColombiaInventoryLevel[] = []
  const take = 500
  for (let skip = 0; ; skip += take) {
    const page = (await inventory.listInventoryLevels(
      {},
      { skip, take }
    )) as ColombiaInventoryLevel[]
    result.push(...page)
    if (page.length < take) return result
  }
}

async function consolidateLegacyStock(
  container: MedusaContainer,
  targetLocationId: string,
  legacyLocationIds: string[],
  locationMetadata: Record<string, unknown>
): Promise<void> {
  if (!legacyLocationIds.length) return
  const inventory: IInventoryService = container.resolve(Modules.INVENTORY)
  const levels = await listAllInventoryLevels(inventory)
  const storedPlan = locationMetadata[STOCK_MIGRATION_KEY]
  const plan: ColombiaStockMigrationPlan =
    resumeOrBuildColombiaStockMigrationPlan(
      storedPlan,
      levels,
      targetLocationId,
      legacyLocationIds
    )

  if (!isColombiaStockMigrationPlan(storedPlan, targetLocationId)) {
    await updateStockLocationsWorkflow(container).run({
      input: {
        selector: { id: targetLocationId },
        update: {
          metadata: {
            ...locationMetadata,
            code: warehouseCode,
            [STOCK_MIGRATION_KEY]: plan,
          },
        },
      },
    })
  }

  for (const entry of plan.entries) {
    const currentLevels = await listAllInventoryLevels(inventory)
    const targetLevel = currentLevels.find(
      (level) =>
        level.inventory_item_id === entry.inventoryItemId &&
        level.location_id === targetLocationId
    )
    if (targetLevel) {
      await updateInventoryLevelsWorkflow(container).run({
        input: {
          updates: [
            {
              id: targetLevel.id,
              inventory_item_id: entry.inventoryItemId,
              location_id: targetLocationId,
              stocked_quantity: entry.stockedQuantity,
              incoming_quantity: entry.incomingQuantity,
            },
          ],
        },
      })
    } else {
      await createInventoryLevelsWorkflow(container).run({
        input: {
          inventory_levels: [
            {
              inventory_item_id: entry.inventoryItemId,
              location_id: targetLocationId,
              stocked_quantity: entry.stockedQuantity,
              incoming_quantity: entry.incomingQuantity,
            },
          ],
        },
      })
    }

    const existingSourceIds = new Set(
      currentLevels
        .filter((level) => legacyLocationIds.includes(level.location_id))
        .map((level) => level.id)
    )
    const sourceIds = entry.sourceLevelIds.filter((id) => existingSourceIds.has(id))
    if (sourceIds.length) {
      await deleteInventoryLevelsWorkflow(container).run({
        input: { id: sourceIds, force: true },
      })
    }
  }

  const remainingLegacyLevels = (await listAllInventoryLevels(inventory)).filter((level) =>
    legacyLocationIds.includes(level.location_id)
  )
  if (remainingLegacyLevels.length) {
    throw new Error(
      "Se detectaron niveles nuevos en bodegas legacy durante la migración; reintente en mantenimiento."
    )
  }

  const { [STOCK_MIGRATION_KEY]: _completedPlan, ...cleanMetadata } = locationMetadata
  await updateStockLocationsWorkflow(container).run({
    input: {
      selector: { id: targetLocationId },
      update: { metadata: { ...cleanMetadata, code: warehouseCode } },
    },
  })
}

/**
 * Migra una instalación existente a Colombia/COP.
 *
 * La eliminación de regiones históricas solo se permite cuando no existen
 * órdenes. Así evitamos dejar snapshots comerciales apuntando a una región
 * retirada. Es intencionalmente idempotente y debe ejecutarse antes de abrir
 * producción al público.
 */
export default async function colombiaOnlyCommerce({
  container,
}: {
  container: MedusaContainer
}) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const fulfillment: IFulfillmentModuleService = container.resolve(ModuleRegistrationName.FULFILLMENT)

  const [
    { data: orders },
    { data: stores },
    { data: regionRows },
    { data: shippingProfiles },
    { data: salesChannels },
  ] = (await Promise.all([
    query.graph({ entity: "order", fields: ["id"], filters: {}, pagination: { take: 1 } }),
    query.graph({ entity: "store", fields: ["id", "default_sales_channel_id"], filters: {} }),
    query.graph({
      entity: "region",
      fields: ["id", "name", "currency_code", "countries.iso_2"],
      filters: {},
    }),
    query.graph({ entity: "shipping_profile", fields: ["id"], filters: {} }),
    query.graph({ entity: "sales_channel", fields: ["id", "name"], filters: {} }),
  ])) as [
    { data: { id: string }[] },
    { data: { id: string; default_sales_channel_id?: string | null }[] },
    { data: Array<{ id: string; currency_code: string; countries?: Array<{ iso_2: string }> }> },
    { data: Array<{ id: string }> },
    { data: Array<{ id: string; name?: string }> },
  ]

  assertColombiaMigrationOrders(orders.length)

  // Medusa crea una fila técnica de tienda durante sus migraciones de módulos,
  // antes de que exista el perfil de envío del primer seed. Esa fila no debe
  // confundirse con una instalación comercial existente.
  if (!stores[0] || !shippingProfiles[0]) {
    logger.info(
      "Migración Colombia/COP pospuesta: la instalación aún no tiene configuración comercial."
    )
    return
  }
  const defaultSalesChannelId =
    stores[0].default_sales_channel_id ??
    salesChannels.find((channel) => channel.name?.toLowerCase() === "colombia")?.id ??
    (salesChannels.length === 1 ? salesChannels[0].id : null)
  if (!defaultSalesChannelId) {
    throw new Error(
      "Migración Colombia cancelada: no existe un sales channel Colombia inequívoco."
    )
  }
  const colombia = regionRows.find(
    (region) =>
      region.currency_code.toLowerCase() === currencyCode ||
      region.countries?.some((country) => country.iso_2.toLowerCase() === countryCode)
  )
  const legacyRegions = regionRows.filter((region) => region.id !== colombia?.id)
  let colombiaRegionId: string
  if (colombia) {
    await updateRegionsWorkflow(container).run({
      input: {
        selector: { id: colombia.id },
        update: {
          name: regionName,
          currency_code: currencyCode,
          countries: [countryCode],
          payment_providers: ["pp_system_default"],
          automatic_taxes: true,
        },
      },
    })
    colombiaRegionId = colombia.id
  } else {
    const { result } = await createRegionsWorkflow(container).run({
      input: {
        regions: [
          {
            name: regionName,
            currency_code: currencyCode,
            countries: [countryCode],
            payment_providers: ["pp_system_default"],
            automatic_taxes: true,
          },
        ],
      },
    })
    colombiaRegionId = result[0].id
  }

  for (const store of stores) {
    await updateStoresWorkflow(container).run({
      input: {
        selector: { id: store.id },
        update: {
          name: `Librería ${regionName}`,
          supported_currencies: [{ currency_code: currencyCode, is_default: true }],
          default_sales_channel_id: defaultSalesChannelId,
        },
      },
    })
  }

  const pricing: IPricingModuleService = container.resolve(Modules.PRICING)
  const { data: variantsWithPrices } = (await query.graph({
    entity: "product_variant",
    fields: [
      "id",
      "prices.id",
      "prices.currency_code",
      "prices.price_rules.attribute",
      "prices.price_rules.value",
    ],
    filters: {},
    pagination: { take: 10_000 },
  })) as {
    data: Array<{
      prices?: Array<{
        id: string
        currency_code?: string | null
        price_rules?: Array<{ attribute?: string | null; value?: string | null }>
      }>
    }>
  }
  const legacyRegionIds = new Set(legacyRegions.map((region) => region.id))
  const legacyPriceIds = [
    ...new Set(
      variantsWithPrices.flatMap((variant) =>
        (variant.prices ?? [])
          .filter(
            (price) =>
              price.currency_code?.toLowerCase() !== currencyCode ||
              price.price_rules?.some(
                (rule) =>
                  rule.attribute === "region_id" &&
                  Boolean(rule.value && legacyRegionIds.has(rule.value))
              )
          )
          .map((price) => price.id)
      )
    ),
  ]
  if (legacyPriceIds.length) await pricing.removePrices(legacyPriceIds)

  const pricePreferences = (await pricing.listPricePreferences(
    {},
    { take: 10_000 }
  )) as Array<{ id: string; attribute?: string | null; value?: string | null }>
  const legacyPreferenceIds = pricePreferences
    .filter(
      (preference) =>
        (preference.attribute === "currency_code" &&
          preference.value?.toLowerCase() !== currencyCode) ||
        (preference.attribute === "region_id" &&
          Boolean(preference.value && legacyRegionIds.has(preference.value)))
    )
    .map((preference) => preference.id)
  if (legacyPreferenceIds.length) {
    await pricing.deletePricePreferences(legacyPreferenceIds)
  }

  const { data: taxRegions } = (await query.graph({
    entity: "tax_region",
    fields: ["id", "country_code"],
    filters: {},
  })) as { data: Array<{ id: string; country_code: string }> }
  const colombiaTaxRegion = taxRegions.find(
    (region) => region.country_code.toLowerCase() === countryCode
  )
  if (!colombiaTaxRegion) {
    await createTaxRegionsWorkflow(container).run({
      input: [{ country_code: countryCode, provider_id: "tp_system" }],
    })
  }
  const legacyTaxIds = taxRegions
    .filter((region) => region.id !== colombiaTaxRegion?.id)
    .map((region) => region.id)
  if (legacyTaxIds.length) {
    await deleteTaxRegionsWorkflow(container).run({ input: { ids: legacyTaxIds } })
  }

  const { data: locations } = (await query.graph({
    entity: "stock_location",
    fields: [
      "id",
      "name",
      "metadata",
      "address.*",
      "sales_channels.id",
      "fulfillment_providers.id",
      "fulfillment_sets.id",
    ],
    filters: {},
  })) as {
    data: Array<{
      id: string
      name: string
      metadata?: Record<string, unknown> | null
      address?: { country_code?: string | null }
      sales_channels?: Array<{ id: string }>
      fulfillment_providers?: Array<{ id: string }>
      fulfillment_sets?: Array<{ id: string }>
    }>
  }
  let locationId = locations.find((location) => location.name === warehouseCode)?.id
  if (!locationId && locations[0]) {
    locationId = locations[0].id
    await updateStockLocationsWorkflow(container).run({
      input: {
        selector: { id: locationId },
        update: {
          name: warehouseCode,
          metadata: { ...(locations[0].metadata ?? {}), code: warehouseCode },
          address: {
            address_1: warehouseCity,
            city: warehouseCity,
            country_code: countryCode.toUpperCase(),
          },
        },
      },
    })
  }
  if (!locationId) {
    const { result } = await createStockLocationsWorkflow(container).run({
      input: {
        locations: [
          {
            name: warehouseCode,
            metadata: { code: warehouseCode },
            address: {
              address_1: warehouseCity,
              city: warehouseCity,
              country_code: countryCode.toUpperCase(),
            },
          },
        ],
      },
    })
    locationId = result[0].id
  }
  const currentLocation = locations.find((candidate) => candidate.id === locationId)
  await updateStockLocationsWorkflow(container).run({
    input: {
      selector: { id: locationId },
      update: {
        name: warehouseCode,
        metadata: { ...(currentLocation?.metadata ?? {}), code: warehouseCode },
        address: {
          address_1: warehouseCity,
          city: warehouseCity,
          country_code: countryCode.toUpperCase(),
        },
      },
    },
  })
  const hasManualProvider = currentLocation?.fulfillment_providers?.some(
    (provider) => provider.id === "manual_manual"
  )
  if (!hasManualProvider) {
    await link.create({
      [Modules.STOCK_LOCATION]: { stock_location_id: locationId },
      [Modules.FULFILLMENT]: { fulfillment_provider_id: "manual_manual" },
    })
  }
  if (defaultSalesChannelId) {
    const alreadyLinked = currentLocation?.sales_channels?.some(
      (channel) => channel.id === defaultSalesChannelId
    )
    if (!alreadyLinked) {
      await linkSalesChannelsToStockLocationWorkflow(container).run({
        input: { id: locationId, add: [defaultSalesChannelId] },
      })
    }
  }

  for (const store of stores) {
    await updateStoresWorkflow(container).run({
      input: {
        selector: { id: store.id },
        update: {
          default_sales_channel_id: defaultSalesChannelId,
          default_region_id: colombiaRegionId,
          default_location_id: locationId,
        },
      },
    })
  }

  const legacyLocationIds = locations
    .filter((candidate) => candidate.id !== locationId)
    .map((candidate) => candidate.id)
  await consolidateLegacyStock(
    container,
    locationId,
    legacyLocationIds,
    currentLocation?.metadata ?? {}
  )
  if (legacyLocationIds.length) {
    await deleteStockLocationsWorkflow(container).run({
      input: { ids: legacyLocationIds },
    })
  }

  type FulfillmentSetRow = {
    id: string
    service_zones?: Array<{
      id: string
      geo_zones?: Array<{ country_code?: string | null }>
    }>
  }
  const { data: fulfillmentSets } = (await query.graph({
    entity: "fulfillment_set",
    fields: ["id", "name", "type", "service_zones.id", "service_zones.geo_zones.country_code"],
    filters: {},
  })) as { data: FulfillmentSetRow[] }
  const zoneCountries = (zone: NonNullable<FulfillmentSetRow["service_zones"]>[number]) =>
    [...new Set((zone.geo_zones ?? []).map((geo) => geo.country_code?.toLowerCase()).filter(Boolean))]
  const isExactColombiaZone = (
    zone: NonNullable<FulfillmentSetRow["service_zones"]>[number]
  ) => {
    const countries = zoneCountries(zone)
    return countries.length === 1 && countries[0] === countryCode
  }
  let targetFulfillmentSet =
    fulfillmentSets.find((set) => set.service_zones?.some(isExactColombiaZone)) ??
    fulfillmentSets.find((set) =>
      set.service_zones?.some((zone) => zoneCountries(zone).includes(countryCode))
    )
  let targetServiceZone = targetFulfillmentSet?.service_zones?.find(isExactColombiaZone)

  const { data: shippingOptions } = (await query.graph({
    entity: "shipping_option",
    fields: [
      "id",
      "service_zone.id",
      "service_zone.geo_zones.country_code",
      "prices.currency_code",
    ],
    filters: {},
  })) as {
    data: Array<{
      id: string
      prices?: Array<{ currency_code?: string | null }>
      service_zone?: {
        id: string
        geo_zones?: Array<{ country_code?: string | null }>
      }
    }>
  }
  const colombiaOption = shippingOptions.find((option) => {
    const currencies = [
      ...new Set(
        (option.prices ?? [])
          .map((price) => price.currency_code?.toLowerCase())
          .filter(Boolean)
      ),
    ]
    return (
      option.service_zone?.id === targetServiceZone?.id &&
      currencies.length === 1 &&
      currencies[0] === currencyCode
    )
  })
  const legacyShippingIds = shippingOptions
    .filter((option) => option.id !== colombiaOption?.id)
    .map((option) => option.id)
  if (legacyShippingIds.length) {
    await deleteShippingOptionsWorkflow(container).run({
      input: { ids: legacyShippingIds },
    })
  }

  if (targetFulfillmentSet) {
    const legacyZoneIds = (targetFulfillmentSet.service_zones ?? [])
      .filter((zone) => zone.id !== targetServiceZone?.id)
      .map((zone) => zone.id)
    if (legacyZoneIds.length) {
      await deleteServiceZonesWorkflow(container).run({
        input: { ids: legacyZoneIds },
      })
    }
  }
  const legacyFulfillmentSetIds = fulfillmentSets
    .filter((set) => set.id !== targetFulfillmentSet?.id)
    .map((set) => set.id)
  if (legacyFulfillmentSetIds.length) {
    await deleteFulfillmentSetsWorkflow(container).run({
      input: { ids: legacyFulfillmentSetIds },
    })
  }

  if (!targetFulfillmentSet) {
    const createdFulfillmentSet = await fulfillment.createFulfillmentSets({
      name: "Despachos Colombia",
      type: "shipping",
      service_zones: [
        {
          name: regionName,
          geo_zones: [{ country_code: countryCode, type: "country" }],
        },
      ],
    })
    targetFulfillmentSet = createdFulfillmentSet
    targetServiceZone = createdFulfillmentSet.service_zones?.[0]
  } else if (!targetServiceZone) {
    targetServiceZone = await fulfillment.createServiceZones({
      name: regionName,
      fulfillment_set_id: targetFulfillmentSet.id,
      geo_zones: [{ country_code: countryCode, type: "country" }],
    })
  }
  if (!targetFulfillmentSet || !targetServiceZone) {
    throw new Error("No fue posible configurar la zona de servicio Colombia.")
  }
  const colombiaFulfillmentSet = targetFulfillmentSet
  const colombiaServiceZone = targetServiceZone

  const fulfillmentSetLinked = currentLocation?.fulfillment_sets?.some(
    (set) => set.id === colombiaFulfillmentSet.id
  )
  if (!fulfillmentSetLinked) {
    await link.create({
      [Modules.STOCK_LOCATION]: { stock_location_id: locationId },
      [Modules.FULFILLMENT]: { fulfillment_set_id: colombiaFulfillmentSet.id },
    })
  }

  if (!colombiaOption) {
    const { data: profiles } = (await query.graph({
      entity: "shipping_profile",
      fields: ["id"],
      filters: {},
    })) as { data: { id: string }[] }
    if (!profiles[0]) throw new Error("No existe shipping profile.")
    await createShippingOptionsWorkflow(container).run({
      input: [
        {
          name: "Envío nacional",
          price_type: "flat",
          provider_id: "manual_manual",
          service_zone_id: colombiaServiceZone.id,
          shipping_profile_id: profiles[0].id,
          type: {
            label: "Envío nacional",
            description: "Entrega dentro de Colombia",
            code: "co-standard",
          },
          prices: [{ region_id: colombiaRegionId, amount: 12_000 }],
          rules: [
            { attribute: "enabled_in_store", value: "true", operator: "eq" },
            { attribute: "is_return", value: "false", operator: "eq" },
          ],
        },
      ],
    })
  }

  if (legacyRegions.length) {
    await deleteRegionsWorkflow(container).run({
      input: { ids: legacyRegions.map((region) => region.id) },
    })
  }

  const [
    { data: finalRegions },
    { data: finalStores },
    { data: finalTaxRegions },
    { data: finalLocations },
    { data: finalFulfillmentSets },
    { data: finalShippingOptions },
    { data: finalVariants },
  ] = (await Promise.all([
    query.graph({
      entity: "region",
      fields: ["currency_code", "countries.iso_2"],
      filters: {},
    }),
    query.graph({
      entity: "store",
      fields: [
        "supported_currencies.currency_code",
        "default_sales_channel_id",
        "default_region_id",
        "default_location_id",
      ],
      filters: {},
    }),
    query.graph({ entity: "tax_region", fields: ["country_code"], filters: {} }),
    query.graph({
      entity: "stock_location",
      fields: ["name", "address.country_code"],
      filters: {},
    }),
    query.graph({
      entity: "fulfillment_set",
      fields: ["id", "service_zones.id", "service_zones.geo_zones.country_code"],
      filters: {},
    }),
    query.graph({
      entity: "shipping_option",
      fields: ["id", "service_zone.geo_zones.country_code", "prices.currency_code"],
      filters: {},
    }),
    query.graph({
      entity: "product_variant",
      fields: ["prices.currency_code"],
      filters: {},
      pagination: { take: 10_000 },
    }),
  ])) as [
    { data: Array<{ currency_code: string; countries?: Array<{ iso_2: string }> | null }> },
    {
      data: Array<{
        supported_currencies?: Array<{ currency_code: string }> | null
        default_sales_channel_id?: string | null
        default_region_id?: string | null
        default_location_id?: string | null
      }>
    },
    { data: Array<{ country_code: string }> },
    { data: Array<{ name: string; address?: { country_code?: string | null } | null }> },
    {
      data: Array<{
        id: string
        service_zones?: Array<{ id: string; geo_zones?: Array<{ country_code: string }> | null }> | null
      }>
    },
    {
      data: Array<{
        id: string
        service_zone?: { geo_zones?: Array<{ country_code: string }> | null } | null
        prices?: Array<{ currency_code: string }> | null
      }>
    },
    { data: Array<{ prices?: Array<{ currency_code: string }> | null }> },
  ]

  assertColombiaOnlySnapshot({
    regions: finalRegions.map((region) => ({
      currencyCode: region.currency_code,
      countryCodes: (region.countries ?? []).map((country) => country.iso_2),
    })),
    storeCurrencyCodes: finalStores.flatMap((store) =>
      (store.supported_currencies ?? []).map((currency) => currency.currency_code)
    ),
    taxCountryCodes: finalTaxRegions.map((region) => region.country_code),
    stockLocations: finalLocations.map((location) => ({
      name: location.name,
      countryCode: location.address?.country_code ?? null,
    })),
    fulfillmentSets: finalFulfillmentSets.map((set) => ({
      serviceZones: (set.service_zones ?? []).map((zone) => ({
        countryCodes: (zone.geo_zones ?? []).map((geo) => geo.country_code),
      })),
    })),
    shippingOptions: finalShippingOptions.map((option) => ({
      countryCodes: (option.service_zone?.geo_zones ?? []).map(
        (geo) => geo.country_code
      ),
      currencyCodes: (option.prices ?? []).map((price) => price.currency_code),
    })),
    variantPriceCurrencyCodes: finalVariants.flatMap((variant) =>
      (variant.prices ?? []).map((price) => price.currency_code)
    ),
  })
  assertColombiaStoreDefaults(
    finalStores.map((store) => ({
      defaultRegionId: store.default_region_id,
      defaultLocationId: store.default_location_id,
      defaultSalesChannelId: store.default_sales_channel_id,
    })),
    {
      regionId: colombiaRegionId,
      locationId,
      salesChannelId: defaultSalesChannelId,
    }
  )
  logger.info("Migración Colombia/COP completada.")
}
