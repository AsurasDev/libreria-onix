import { ContainerRegistrationKeys, ModuleRegistrationName } from "@medusajs/framework/utils"
import * as flows from "@medusajs/medusa/core-flows"
import initialDataSeed from "../../../src/migration-scripts/initial-data-seed"
import colombiaOnlyCommerce from "../../../src/migration-scripts/colombia-only-commerce"
import { ensureCurrencyEquivalence } from "../../../src/modules/currency-equivalence/rates"

jest.mock("@medusajs/medusa/core-flows", () => ({
  createApiKeysWorkflow: jest.fn(), createRegionsWorkflow: jest.fn(), createSalesChannelsWorkflow: jest.fn(),
  createShippingOptionsWorkflow: jest.fn(), createShippingProfilesWorkflow: jest.fn(), createStockLocationsWorkflow: jest.fn(),
  createStoresWorkflow: jest.fn(), createTaxRegionsWorkflow: jest.fn(), linkSalesChannelsToApiKeyWorkflow: jest.fn(),
  linkSalesChannelsToStockLocationWorkflow: jest.fn(), updateSalesChannelsWorkflow: jest.fn(), updateStoresWorkflow: jest.fn(),
}))
jest.mock("../../../src/migration-scripts/colombia-only-commerce", () => ({ __esModule: true, default: jest.fn() }))
jest.mock("../../../src/modules/currency-equivalence/rates", () => ({ ensureCurrencyEquivalence: jest.fn() }))

const workflow = (result?: unknown) => ({ run: jest.fn().mockResolvedValue(result === undefined ? {} : { result }) })

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(ensureCurrencyEquivalence).mockResolvedValue({ sourceCurrency: "EUR", targetCurrency: "COP", rate: 4500 } as never)
  jest.mocked(colombiaOnlyCommerce).mockResolvedValue(undefined)
  jest.mocked(flows.createSalesChannelsWorkflow).mockReturnValue(workflow([{ id: "channel" }]) as never)
  jest.mocked(flows.createApiKeysWorkflow).mockReturnValue(workflow([{ id: "key" }]) as never)
  jest.mocked(flows.createStoresWorkflow).mockReturnValue(workflow([{ id: "store" }]) as never)
  jest.mocked(flows.createRegionsWorkflow).mockReturnValue(workflow([{ id: "region" }]) as never)
  jest.mocked(flows.createStockLocationsWorkflow).mockReturnValue(workflow([{ id: "location" }]) as never)
  jest.mocked(flows.createShippingProfilesWorkflow).mockReturnValue(workflow([{ id: "profile" }]) as never)
  for (const fn of [flows.createShippingOptionsWorkflow, flows.createTaxRegionsWorkflow,
    flows.linkSalesChannelsToApiKeyWorkflow, flows.linkSalesChannelsToStockLocationWorkflow,
    flows.updateSalesChannelsWorkflow, flows.updateStoresWorkflow]) jest.mocked(fn).mockReturnValue(workflow() as never)
})

function fixture(rows: unknown[][]) {
  const graph = jest.fn()
  for (const data of rows) graph.mockResolvedValueOnce({ data })
  const logger = { info: jest.fn() }
  const link = { create: jest.fn() }
  const fulfillment = { createFulfillmentSets: jest.fn().mockResolvedValue({ id: "set", service_zones: [{ id: "zone" }] }) }
  const dependencies: Record<string, unknown> = {
    [ContainerRegistrationKeys.LOGGER]: logger, [ContainerRegistrationKeys.LINK]: link,
    [ContainerRegistrationKeys.QUERY]: { graph }, [ModuleRegistrationName.FULFILLMENT]: fulfillment,
  }
  const container = { resolve: jest.fn((key: string) => dependencies[key]) } as never
  return { container, graph, logger, link, fulfillment }
}

test("first seed creates every Colombia commercial default and then reconciles invariants", async () => {
  const sample = fixture([[], [], [], []])
  await initialDataSeed({ container: sample.container })
  expect(ensureCurrencyEquivalence).toHaveBeenCalledWith(sample.container, expect.objectContaining({
    sourceCurrency: "EUR", targetCurrency: "COP", rate: 3800, source: "bootstrap",
  }))
  expect(flows.createSalesChannelsWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.createApiKeysWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.linkSalesChannelsToApiKeyWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.createStoresWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.createRegionsWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.createTaxRegionsWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.createStockLocationsWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.createShippingProfilesWorkflow).toHaveBeenCalledWith(sample.container)
  expect(sample.fulfillment.createFulfillmentSets).toHaveBeenCalled()
  expect(flows.createShippingOptionsWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.linkSalesChannelsToStockLocationWorkflow).toHaveBeenCalledWith(sample.container)
  expect(sample.link.create).toHaveBeenCalledTimes(2)
  expect(colombiaOnlyCommerce).not.toHaveBeenCalled()
  expect(sample.logger.info).toHaveBeenLastCalledWith("Seed Colombia/COP completado sin catálogo de demostración.")
})

test("an existing commercial seed delegates to invariant reconciliation without recreating resources", async () => {
  const sample = fixture([
    [{ id: "store", default_sales_channel_id: "channel" }], [{ id: "profile" }],
    [{ id: "channel", name: "Colombia" }], [{ id: "key", type: "publishable", sales_channels: [{ id: "channel" }] }],
  ])
  await initialDataSeed({ container: sample.container })
  expect(colombiaOnlyCommerce).toHaveBeenCalledWith({ container: sample.container })
  expect(flows.createSalesChannelsWorkflow).not.toHaveBeenCalled()
  expect(sample.logger.info).toHaveBeenCalledWith(expect.stringContaining("ya existía"))
})

test("partial seeds reuse and update the owned store, channel and linked publishable key", async () => {
  const sample = fixture([
    [{ id: "store", default_sales_channel_id: "channel" }], [],
    [{ id: "channel", name: "Legacy" }], [
      { id: "secret", type: "secret", title: "Internal" },
      { id: "other-store", type: "publishable", title: "Segundazo Libros" },
      { id: "key", type: "publishable", sales_channels: [{ id: "channel" }] },
    ],
  ])
  await initialDataSeed({ container: sample.container })
  expect(flows.updateSalesChannelsWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.createSalesChannelsWorkflow).not.toHaveBeenCalled()
  expect(flows.createApiKeysWorkflow).not.toHaveBeenCalled()
  expect(flows.linkSalesChannelsToApiKeyWorkflow).not.toHaveBeenCalled()
  expect(flows.updateStoresWorkflow).toHaveBeenCalledWith(sample.container)
  expect(flows.createStoresWorkflow).not.toHaveBeenCalled()
  expect(flows.createShippingProfilesWorkflow).toHaveBeenCalledWith(sample.container)
})
