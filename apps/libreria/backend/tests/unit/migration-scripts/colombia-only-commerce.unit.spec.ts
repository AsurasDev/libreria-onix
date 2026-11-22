import { ContainerRegistrationKeys, ModuleRegistrationName, Modules } from "@medusajs/framework/utils"
import * as flows from "@medusajs/medusa/core-flows"
import colombiaOnlyCommerce from "../../../src/migration-scripts/colombia-only-commerce"

jest.mock("@medusajs/medusa/core-flows", () => ({
  createInventoryLevelsWorkflow: jest.fn(),
  createRegionsWorkflow: jest.fn(),
  createShippingOptionsWorkflow: jest.fn(),
  createStockLocationsWorkflow: jest.fn(),
  createTaxRegionsWorkflow: jest.fn(),
  deleteFulfillmentSetsWorkflow: jest.fn(),
  deleteInventoryLevelsWorkflow: jest.fn(),
  deleteRegionsWorkflow: jest.fn(),
  deleteServiceZonesWorkflow: jest.fn(),
  deleteShippingOptionsWorkflow: jest.fn(),
  deleteStockLocationsWorkflow: jest.fn(),
  deleteTaxRegionsWorkflow: jest.fn(),
  linkSalesChannelsToStockLocationWorkflow: jest.fn(),
  updateInventoryLevelsWorkflow: jest.fn(),
  updateRegionsWorkflow: jest.fn(),
  updateStockLocationsWorkflow: jest.fn(),
  updateStoresWorkflow: jest.fn(),
}))

const workflow = (result?: unknown) => ({
  run: jest.fn().mockResolvedValue(result === undefined ? {} : { result }),
})

type StateOptions = {
  configured?: boolean
  createCommerce?: boolean
  channelAmbiguous?: boolean
  legacy?: boolean
  renameLocation?: boolean
  legacyLocation?: boolean
  legacyFulfillment?: boolean
  mixedColombiaZone?: boolean
  missingSecondProfile?: boolean
}

function state(options: StateOptions = {}) {
  const configured = options.configured !== false
  const createCommerce = options.createCommerce === true
  const ids = { store: "store", channel: "channel", region: "region-co", location: "warehouse", set: "set-co", zone: "zone-co", option: "shipping-co" }
  const calls = new Map<string, number>()
  const graph = jest.fn(async ({ entity }: { entity: string }) => {
    const count = calls.get(entity) ?? 0
    calls.set(entity, count + 1)
    if (entity === "order") return { data: [] }
    if (entity === "store") {
      if (!configured) return { data: [] }
      if (count === 0) return { data: [{ id: ids.store, default_sales_channel_id: options.channelAmbiguous ? null : ids.channel }] }
      return { data: [{ supported_currencies: [{ currency_code: "cop" }], default_sales_channel_id: ids.channel,
        default_region_id: ids.region, default_location_id: ids.location }] }
    }
    if (entity === "shipping_profile") return { data: configured && !(options.missingSecondProfile && count > 0) ? [{ id: "profile" }] : [] }
    if (entity === "sales_channel") return { data: options.channelAmbiguous
      ? [{ id: "one", name: "A" }, { id: "two", name: "B" }]
      : [{ id: ids.channel, name: "Colombia" }] }
    if (entity === "region") {
      if (count === 0) return { data: createCommerce ? [] : [
        { id: ids.region, name: "Old", currency_code: "COP", countries: [{ iso_2: "CO" }] },
        ...(options.legacy ? [{ id: "region-us", name: "US", currency_code: "usd", countries: [{ iso_2: "us" }] }] : []),
      ] }
      return { data: [{ currency_code: "cop", countries: [{ iso_2: "co" }] }] }
    }
    if (entity === "product_variant") {
      if (count === 0) return { data: [{ prices: options.legacy ? [
        { id: "cop", currency_code: "cop" }, { id: "usd", currency_code: "usd" },
      ] : [{ id: "cop", currency_code: "cop" }] }] }
      return { data: [{ prices: [{ currency_code: "cop" }] }] }
    }
    if (entity === "tax_region") {
      if (count === 0) return { data: createCommerce ? [] : [
        { id: "tax-co", country_code: "co" },
        ...(options.legacy ? [{ id: "tax-us", country_code: "us" }] : []),
      ] }
      return { data: [{ country_code: "co" }] }
    }
    if (entity === "stock_location") {
      if (count === 0) return { data: createCommerce ? [] : [{
        id: ids.location, name: options.renameLocation ? "old-warehouse" : "warehouse-co", metadata: options.renameLocation ? null : { retained: true }, address: { country_code: "CO" },
        sales_channels: [{ id: ids.channel }], fulfillment_providers: [{ id: "manual_manual" }],
        fulfillment_sets: [{ id: ids.set }],
      }, ...(options.legacyLocation ? [{id:"legacy-location",name:"legacy",metadata:{},address:{country_code:"US"},sales_channels:[],fulfillment_providers:[],fulfillment_sets:[]}] : [])] }
      return { data: [{ name: "warehouse-co", address: { country_code: "CO" } }] }
    }
    if (entity === "fulfillment_set") {
      if (count === 0) return { data: createCommerce ? [] : [{ id: ids.set, service_zones: [{
        id: ids.zone, geo_zones: options.mixedColombiaZone ? [{country_code:"co"},{country_code:"us"}] : [{ country_code: "co" }],
      }, ...(options.legacyFulfillment ? [{id:"zone-old",geo_zones:[{country_code:"us"}]}] : [])] },
      ...(options.legacyFulfillment ? [{id:"set-old",service_zones:[{id:"zone-us",geo_zones:[{country_code:"us"}]}]}] : [])] }
      return { data: [{ id: ids.set, service_zones: [{ id: ids.zone, geo_zones: [{ country_code: "co" }] }] }] }
    }
    if (entity === "shipping_option") {
      if (count === 0) return { data: createCommerce ? [] : [{ id: ids.option,
        service_zone: { id: ids.zone, geo_zones: [{ country_code: "co" }] }, prices: [{ currency_code: "cop" }] },
        ...(options.legacyFulfillment ? [{id:"shipping-old",service_zone:{id:"zone-old",geo_zones:[{country_code:"us"}]},prices:[]}] : [])] }
      return { data: [{ id: ids.option, service_zone: { geo_zones: [{ country_code: "co" }] },
        prices: [{ currency_code: "cop" }] }] }
    }
    throw new Error(`Unexpected graph entity ${entity}`)
  })
  const logger = { info: jest.fn() }
  const pricing = {
    removePrices: jest.fn(),
    listPricePreferences: jest.fn().mockResolvedValue(options.legacy ? [
      { id: "pref-usd", attribute: "currency_code", value: "usd" },
      { id: "pref-region", attribute: "region_id", value: "region-us" },
    ] : []),
    deletePricePreferences: jest.fn(),
  }
  const legacyLevel={id:"level-old",inventory_item_id:"item",location_id:"legacy-location",stocked_quantity:3,incoming_quantity:1,reserved_quantity:0}
  const inventory = { listInventoryLevels: options.legacyLocation
    ? jest.fn().mockResolvedValueOnce([legacyLevel]).mockResolvedValueOnce([legacyLevel]).mockResolvedValue([])
    : jest.fn().mockResolvedValue([]) }
  const link = { create: jest.fn() }
  const fulfillment = {
    createFulfillmentSets: jest.fn().mockResolvedValue({ id: ids.set, service_zones: [{ id: ids.zone, geo_zones: [{ country_code: "co" }] }] }),
    createServiceZones: jest.fn().mockResolvedValue({id:"zone-created",geo_zones:[{country_code:"co"}]}),
  }
  const dependencies: Record<string, unknown> = {
    [ContainerRegistrationKeys.QUERY]: { graph }, [ContainerRegistrationKeys.LOGGER]: logger,
    [ContainerRegistrationKeys.LINK]: link, [Modules.PRICING]: pricing, [Modules.INVENTORY]: inventory,
    [ModuleRegistrationName.FULFILLMENT]: fulfillment,
  }
  const container = { resolve: jest.fn((key: string) => dependencies[key]) } as never
  return { container, graph, logger, pricing, inventory, link, fulfillment, ids }
}

beforeEach(() => {
  jest.clearAllMocks()
  for (const value of Object.values(flows)) {
    if (typeof value === "function" && "mockReturnValue" in value) {
      jest.mocked(value as jest.Mock).mockReturnValue(workflow() as never)
    }
  }
  jest.mocked(flows.createRegionsWorkflow).mockReturnValue(workflow([{ id: "region-co" }]) as never)
  jest.mocked(flows.createStockLocationsWorkflow).mockReturnValue(workflow([{ id: "warehouse" }]) as never)
})

test("an unconfigured technical store postpones migration without commercial writes", async () => {
  const sample = state({ configured: false })
  await colombiaOnlyCommerce({ container: sample.container })
  expect(sample.logger.info).toHaveBeenCalledWith(expect.stringContaining("pospuesta"))
  expect(flows.updateStoresWorkflow).not.toHaveBeenCalled()
})

test("migration fails closed when no Colombia sales channel is unambiguous", async () => {
  const sample = state({ channelAmbiguous: true })
  await expect(colombiaOnlyCommerce({ container: sample.container })).rejects.toThrow("sales channel Colombia inequívoco")
})

test("an existing Colombia installation is normalized and its legacy commercial rows are removed", async () => {
  const sample = state({ legacy: true })
  await colombiaOnlyCommerce({ container: sample.container })
  expect(sample.pricing.removePrices).toHaveBeenCalledWith(["usd"])
  expect(sample.pricing.deletePricePreferences).toHaveBeenCalledWith(["pref-usd", "pref-region"])
  expect(flows.updateRegionsWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.deleteRegionsWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.deleteTaxRegionsWorkflow).toHaveBeenCalledWith(sample.container)
  expect(sample.link.create).not.toHaveBeenCalled()
  expect(sample.logger.info).toHaveBeenLastCalledWith("Migración Colombia/COP completada.")
})

test("a first commercial setup creates the Colombia region, warehouse, tax, fulfillment and shipping option", async () => {
  const sample = state({ createCommerce: true })
  await colombiaOnlyCommerce({ container: sample.container })
  expect(flows.createRegionsWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.createStockLocationsWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.createTaxRegionsWorkflow).toHaveBeenCalledWith(sample.container)
  expect(sample.fulfillment.createFulfillmentSets).toHaveBeenCalledWith(expect.objectContaining({
    name: "Despachos Colombia", service_zones: [expect.objectContaining({ name: "Colombia" })],
  }))
  expect(flows.createShippingOptionsWorkflow).toHaveBeenCalledWith(sample.container)
  expect(sample.link.create).toHaveBeenCalledTimes(2)
  expect(flows.linkSalesChannelsToStockLocationWorkflow).toHaveBeenCalledWith(sample.container)
  expect(sample.logger.info).toHaveBeenLastCalledWith("Migración Colombia/COP completada.")
})

test("migration renames a legacy warehouse and consolidates its stock levels", async () => {
  const sample=state({renameLocation:true,legacyLocation:true})
  await colombiaOnlyCommerce({container:sample.container})
  expect(flows.createInventoryLevelsWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.deleteInventoryLevelsWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.deleteStockLocationsWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.updateStockLocationsWorkflow).toHaveBeenCalledWith(sample.container)
})

test("migration removes legacy fulfillment rows and repairs a mixed Colombia zone", async () => {
  const legacy=state({legacyFulfillment:true})
  await colombiaOnlyCommerce({container:legacy.container})
  expect(flows.deleteShippingOptionsWorkflow).toHaveBeenCalledWith(legacy.container)
  expect(flows.deleteServiceZonesWorkflow).toHaveBeenCalledWith(legacy.container)
  expect(flows.deleteFulfillmentSetsWorkflow).toHaveBeenCalledWith(legacy.container)

  const mixed=state({mixedColombiaZone:true})
  await colombiaOnlyCommerce({container:mixed.container})
  expect(mixed.fulfillment.createServiceZones).toHaveBeenCalledWith(expect.objectContaining({fulfillment_set_id:mixed.ids.set}))
  expect(flows.createShippingOptionsWorkflow).toHaveBeenCalledWith(mixed.container)
})

test("migration fails closed if shipping profiles disappear during setup", async () => {
  const sample=state({createCommerce:true,missingSecondProfile:true})
  await expect(colombiaOnlyCommerce({container:sample.container})).rejects.toThrow("shipping profile")
})
