import { MedusaContainer } from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  ModuleRegistrationName,
  Modules,
} from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingOptionsWorkflow,
  createShippingProfilesWorkflow,
  createStockLocationsWorkflow,
  createStoresWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateSalesChannelsWorkflow,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows"
import { COLOMBIA_COMMERCE } from "../lib/colombia-commerce"
import { ensureCurrencyEquivalence } from "../modules/currency-equivalence/rates"
import colombiaOnlyCommerce from "./colombia-only-commerce"

const { countryCode, currencyCode, regionName, warehouseCity, warehouseCode } =
  COLOMBIA_COMMERCE

export default async function initialDataSeed({
  container,
}: {
  container: MedusaContainer
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const fulfillment = container.resolve(ModuleRegistrationName.FULFILLMENT)
  const eurCopRate = Number(process.env.EUR_COP_RATE ?? "3800")
  const equivalence = await ensureCurrencyEquivalence(container, {
    sourceCurrency: "EUR",
    targetCurrency: "COP",
    rate: eurCopRate,
    source: "bootstrap",
  })
  logger.info(
    `Equivalencia ${equivalence.sourceCurrency}/${equivalence.targetCurrency} ` +
      `disponible: ${equivalence.rate}.`
  )

  const [
    { data: existingStores },
    { data: existingShippingProfiles },
    { data: existingSalesChannels },
    { data: existingApiKeys },
  ] =
    (await Promise.all([
      query.graph({
        entity: "store",
        fields: ["id", "default_sales_channel_id"],
        filters: {},
        pagination: { take: 1 },
      }),
      query.graph({
        entity: "shipping_profile",
        fields: ["id"],
        filters: {},
        pagination: { take: 1 },
      }),
      query.graph({
        entity: "sales_channel",
        fields: ["id", "name"],
        filters: {},
      }),
      query.graph({
        entity: "api_key",
        fields: ["id", "title", "type", "sales_channels.id"],
        filters: {},
      }),
    ])) as [
      { data: Array<{ id: string; default_sales_channel_id?: string | null }> },
      { data: Array<{ id: string }> },
      { data: Array<{ id: string; name: string }> },
      {
        data: Array<{
          id: string
          type: string
          title?: string
          sales_channels?: Array<{ id: string }>
        }>
      },
    ]

  if (
    existingStores.length &&
    existingShippingProfiles.length &&
    existingSalesChannels.length
  ) {
    await colombiaOnlyCommerce({ container })
    logger.info("Seed Colombia/COP ya existía; se reconciliaron sus invariantes.")
    return
  }

  let salesChannel = existingStores[0]?.default_sales_channel_id
    ? existingSalesChannels.find(
        (candidate) => candidate.id === existingStores[0].default_sales_channel_id
      )
    : existingSalesChannels[0]
  if (salesChannel) {
    await updateSalesChannelsWorkflow(container).run({
      input: {
        selector: { id: salesChannel.id },
        update: {
          name: "Colombia",
          description: "Canal único de la librería en Colombia",
        },
      },
    })
  } else {
    const { result } = await createSalesChannelsWorkflow(container).run({
      input: {
        salesChannelsData: [
          { name: "Colombia", description: "Canal único de la librería en Colombia" },
        ],
      },
    })
    salesChannel = result[0]
  }

  const existingPublishableKey = existingApiKeys.find(
    (key) => key.type === "publishable" && !["Segundazo Libros", "Filosófica"].includes(key.title ?? "")
  )
  let publishableKeyId = existingPublishableKey?.id
  let publishableKeyLinked = existingPublishableKey?.sales_channels?.some(
    (channel) => channel.id === salesChannel.id
  ) ?? false
  if (!publishableKeyId) {
    const { result } = await createApiKeysWorkflow(container).run({
      input: {
        api_keys: [
          { title: "Storefront Colombia", type: "publishable", created_by: "" },
        ],
      },
    })
    publishableKeyId = result[0].id
    publishableKeyLinked = false
  }
  if (!publishableKeyLinked) {
    await linkSalesChannelsToApiKeyWorkflow(container).run({
      input: { id: publishableKeyId, add: [salesChannel.id] },
    })
  }

  const storeData = {
    name: `Librería ${regionName}`,
    supported_currencies: [{ currency_code: currencyCode, is_default: true }],
    default_sales_channel_id: salesChannel.id,
  }
  let storeId: string
  if (existingStores[0]) {
    await updateStoresWorkflow(container).run({
      input: { selector: { id: existingStores[0].id }, update: storeData },
    })
    storeId = existingStores[0].id
  } else {
    const { result } = await createStoresWorkflow(container).run({
      input: { stores: [storeData] },
    })
    storeId = result[0].id
  }

  const { result: regions } = await createRegionsWorkflow(container).run({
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
  const region = regions[0]
  await createTaxRegionsWorkflow(container).run({
    input: [{ country_code: countryCode, provider_id: "tp_system" }],
  })

  const { result: locations } = await createStockLocationsWorkflow(container).run({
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
  const stockLocation = locations[0]
  await link.create({
    [Modules.STOCK_LOCATION]: { stock_location_id: stockLocation.id },
    [Modules.FULFILLMENT]: { fulfillment_provider_id: "manual_manual" },
  })

  const shippingProfile = existingShippingProfiles[0] ??
    (
      await createShippingProfilesWorkflow(container).run({
        input: { data: [{ name: "Libros", type: "default" }] },
      })
    ).result[0]

  const fulfillmentSet = await (fulfillment as any).createFulfillmentSets({
    name: "Despachos Colombia",
    type: "shipping",
    service_zones: [
      {
        name: regionName,
        geo_zones: [{ country_code: countryCode, type: "country" }],
      },
    ],
  })
  await link.create({
    [Modules.STOCK_LOCATION]: { stock_location_id: stockLocation.id },
    [Modules.FULFILLMENT]: { fulfillment_set_id: fulfillmentSet.id },
  })

  await createShippingOptionsWorkflow(container).run({
    input: [
      {
        name: "Envío nacional",
        price_type: "flat",
        provider_id: "manual_manual",
        service_zone_id: fulfillmentSet.service_zones[0].id,
        shipping_profile_id: shippingProfile.id,
        type: {
          label: "Envío nacional",
          description: "Entrega dentro de Colombia",
          code: "co-standard",
        },
        prices: [{ region_id: region.id, amount: 12_000 }],
        rules: [
          { attribute: "enabled_in_store", value: "true", operator: "eq" },
          { attribute: "is_return", value: "false", operator: "eq" },
        ],
      },
    ],
  })
  await linkSalesChannelsToStockLocationWorkflow(container).run({
    input: { id: stockLocation.id, add: [salesChannel.id] },
  })
  await updateStoresWorkflow(container).run({
    input: {
      selector: { id: storeId },
      update: {
        default_sales_channel_id: salesChannel.id,
        default_region_id: region.id,
        default_location_id: stockLocation.id,
      },
    },
  })

  logger.info("Seed Colombia/COP completado sin catálogo de demostración.")
}
