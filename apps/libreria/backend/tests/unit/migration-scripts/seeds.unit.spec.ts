import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createCollectionsWorkflow,
  createProductCategoriesWorkflow,
  createSalesChannelsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateCollectionsWorkflow,
  updateProductsWorkflow,
  updateRegionsWorkflow,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows"
import authorsBooksLink from "../../../src/migration-scripts/authors-books-link"
import authorsCategoriesMigration from "../../../src/migration-scripts/authors-categories-migration"
import authorsCollectionsSeed from "../../../src/migration-scripts/authors-collections-seed"
import brandImagesSeed from "../../../src/migration-scripts/brand-images-seed"
import enableMercadoPago from "../../../src/migration-scripts/enable-mercadopago"
import provisionFilosofica from "../../../src/migration-scripts/filosofica-store"
import localInventoryGuard from "../../../src/migration-scripts/local-inventory-guard"
import provisionSegundazo, { provisionBookstore } from "../../../src/migration-scripts/segundazo-store"
import storeUiTextsSeed from "../../../src/migration-scripts/store-ui-texts-seed"

jest.mock("@medusajs/medusa/core-flows", () => ({
  createApiKeysWorkflow: jest.fn(),
  createCollectionsWorkflow: jest.fn(),
  createProductCategoriesWorkflow: jest.fn(),
  createSalesChannelsWorkflow: jest.fn(),
  linkSalesChannelsToApiKeyWorkflow: jest.fn(),
  linkSalesChannelsToStockLocationWorkflow: jest.fn(),
  updateCollectionsWorkflow: jest.fn(),
  updateProductsWorkflow: jest.fn(),
  updateRegionsWorkflow: jest.fn(),
  updateStoresWorkflow: jest.fn(),
}))

const workflow = (result: unknown = undefined) => ({
  run: jest.fn().mockResolvedValue(result === undefined ? {} : { result }),
})

function containerFixture(dependencies: Record<string, unknown>) {
  return {
    resolve: jest.fn((key: string) => {
      if (!(key in dependencies)) throw new Error(`Unexpected dependency: ${key}`)
      return dependencies[key]
    }),
  } as never
}

beforeEach(() => {
  jest.clearAllMocks()
  delete process.env.MERCADOPAGO_ENABLED
})

test("author collection seed sends the complete curated metadata to the workflow", async () => {
  const logger = { info: jest.fn() }
  const create = workflow()
  jest.mocked(createCollectionsWorkflow).mockReturnValue(create as never)
  await authorsCollectionsSeed({
    container: containerFixture({ [ContainerRegistrationKeys.LOGGER]: logger }),
  })
  const collections = create.run.mock.calls[0][0].input.collections
  expect(collections).toHaveLength(19)
  expect(collections[0]).toEqual(expect.objectContaining({
    handle: "juan-rulfo",
    metadata: expect.objectContaining({ country: "MX", born: 1917, died: 1986 }),
  }))
  expect(logger.info).toHaveBeenLastCalledWith("Created 19 author collections.")
})

test("author category migration creates the hierarchy, links collection products and remains idempotent", async () => {
  const logger = { info: jest.fn(), warn: jest.fn() }
  const query = { graph: jest.fn()
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: [{ id: "juan", handle: "juan-rulfo" }] })
    .mockResolvedValueOnce({ data: [{ id: "collection", handle: "juan-rulfo",
      products: [{ id: "book", categories: [] }] }, { id: "ignored", handle: "not-an-author", products: [] }] }) }
  const parent = workflow([{ id: "authors-parent" }])
  const authors = workflow()
  const update = workflow()
  jest.mocked(createProductCategoriesWorkflow).mockReturnValueOnce(parent as never).mockReturnValueOnce(authors as never)
  jest.mocked(updateProductsWorkflow).mockReturnValue(update as never)
  const container = containerFixture({
    [ContainerRegistrationKeys.LOGGER]: logger, [ContainerRegistrationKeys.QUERY]: query,
  })
  await authorsCategoriesMigration({ container })
  const created = authors.run.mock.calls[0][0].input.product_categories
  expect(created).toHaveLength(19)
  expect(created[0]).toEqual(expect.objectContaining({ parent_category_id: "authors-parent", metadata: expect.objectContaining({ country: "MX" }) }))
  expect(update.run).toHaveBeenCalledWith({ input: { products: [{ id: "book", category_ids: ["juan"] }] } })

  const existing = [{ id: "authors-parent", handle: "autores" },
    ...created.map((category: { handle: string }, index: number) => ({ id: `author-${index}`, handle: category.handle }))]
  const juan = existing.find((category) => category.handle === "juan-rulfo")!
  query.graph.mockReset()
    .mockResolvedValueOnce({ data: existing })
    .mockResolvedValueOnce({ data: existing })
    .mockResolvedValueOnce({ data: [{ id: "collection", handle: "juan-rulfo",
      products: [{ id: "book", categories: [{ id: juan.id }] }] }] })
  await authorsCategoriesMigration({ container })
  expect(createProductCategoriesWorkflow).toHaveBeenCalledTimes(2)
  expect(update.run).toHaveBeenCalledTimes(1)
  expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("skipped creation"))
})

test("store UI seed aborts without a store and preserves administrator overrides", async () => {
  const logger = { info: jest.fn(), error: jest.fn() }
  const query = { graph: jest.fn().mockResolvedValueOnce({ data: [] }) }
  const update = workflow()
  jest.mocked(updateStoresWorkflow).mockReturnValue(update as never)
  const container = containerFixture({
    [ContainerRegistrationKeys.LOGGER]: logger,
    [ContainerRegistrationKeys.QUERY]: query,
  })
  await storeUiTextsSeed({ container })
  expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("No store found"))
  query.graph.mockResolvedValueOnce({
    data: [{ id: "store", metadata: { retained: true, ui_texts: { hero_location: "Mi dirección" } } }],
  })
  await storeUiTextsSeed({ container })
  expect(update.run).toHaveBeenCalledWith({ input: {
    selector: { id: "store" },
    update: { metadata: expect.objectContaining({
      retained: true,
      ui_texts: expect.objectContaining({ hero_location: "Mi dirección", hero_tagline: expect.any(String) }),
    }) },
  } })
  const allTexts = update.run.mock.calls[0][0].input.update.metadata.ui_texts
  query.graph.mockResolvedValueOnce({ data: [{ id: "store", metadata: { ui_texts: allTexts } }] })
  await storeUiTextsSeed({ container })
  expect(update.run).toHaveBeenCalledTimes(1)
  expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("nothing to seed"))
})

test("brand seed creates missing publisher categories and updates only known authors", async () => {
  const logger = { info: jest.fn(), warn: jest.fn() }
  const query = { graph: jest.fn()
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: [{ id: "author", handle: "monica-ojeda", metadata: { retained: true } }] }) }
  const createParent = workflow([{ id: "parent" }])
  const createPublishers = workflow()
  jest.mocked(createProductCategoriesWorkflow)
    .mockReturnValueOnce(createParent as never)
    .mockReturnValueOnce(createPublishers as never)
  const update = workflow()
  jest.mocked(updateCollectionsWorkflow).mockReturnValue(update as never)
  await brandImagesSeed({ container: containerFixture({
    [ContainerRegistrationKeys.LOGGER]: logger,
    [ContainerRegistrationKeys.QUERY]: query,
  }) })
  expect(createPublishers.run.mock.calls[0][0].input.product_categories).toHaveLength(6)
  expect(update.run).toHaveBeenCalledTimes(1)
  expect(update.run).toHaveBeenCalledWith({ input: {
    selector: { id: "author" },
    update: { metadata: { retained: true, image: expect.stringContaining("monica-ojeda") } },
  } })
  expect(logger.warn).toHaveBeenCalledTimes(2)

  query.graph.mockReset()
    .mockResolvedValueOnce({ data: [
      { id: "parent", handle: "editoriales" },
      ...["anagrama", "sexto-piso", "paginas-espuma", "random-house", "alfaguara", "perifrica"]
        .map((handle) => ({ id: handle, handle })),
    ] })
    .mockResolvedValueOnce({ data: [] })
  await brandImagesSeed({ container: containerFixture({
    [ContainerRegistrationKeys.LOGGER]: logger,
    [ContainerRegistrationKeys.QUERY]: query,
  }) })
  expect(createProductCategoriesWorkflow).toHaveBeenCalledTimes(2)
  expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("skipped creation"))
})

test("author link migration distinguishes missing, existing and newly linked books", async () => {
  const logger = { info: jest.fn(), warn: jest.fn() }
  const query = { graph: jest.fn()
    .mockResolvedValueOnce({ data: [
      { id: "author-1", handle: "juan-rulfo" },
      { id: "author-2", handle: "julio-cortazar" },
    ] })
    .mockResolvedValueOnce({ data: [
      { id: "book-1", handle: "pedro-paramo", categories: [] },
      { id: "book-2", handle: "rayuela", categories: [{ id: "author-2", handle: "julio-cortazar" }] },
      { id: "book-3", handle: "ficciones", categories: [] },
    ] }) }
  const update = workflow()
  jest.mocked(updateProductsWorkflow).mockReturnValue(update as never)
  await authorsBooksLink({ container: containerFixture({
    [ContainerRegistrationKeys.LOGGER]: logger,
    [ContainerRegistrationKeys.QUERY]: query,
  }) })
  expect(update.run).toHaveBeenCalledTimes(1)
  expect(update.run).toHaveBeenCalledWith({ input: { products: [{
    id: "book-1", category_ids: ["author-1"],
  }] } })
  expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("Updated: 1"))
  expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("Author category not found"))
  expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("Product not found"))
})

test("Mercado Pago enablement fails closed and only updates the unique Colombia region", async () => {
  const region = { listRegions: jest.fn() }
  const container = containerFixture({ [Modules.REGION]: region })
  await expect(enableMercadoPago({ container })).rejects.toThrow("Configure Mercado Pago")
  process.env.MERCADOPAGO_ENABLED = "true"
  region.listRegions.mockResolvedValue([])
  await expect(enableMercadoPago({ container })).rejects.toThrow("Expected one COP region")
  region.listRegions.mockResolvedValue([
    { id: "co", countries: [{ iso_2: "co" }] },
    { id: "other", countries: [{ iso_2: "pe" }] },
  ])
  const update = workflow()
  jest.mocked(updateRegionsWorkflow).mockReturnValue(update as never)
  await enableMercadoPago({ container })
  expect(update.run).toHaveBeenCalledWith({ input: {
    selector: { id: "co" }, update: { payment_providers: ["pp_mercadopago_mercadopago"] },
  } })
})

test("bookstore provisioning creates missing resources and reconciles an existing key", async () => {
  const logger = { info: jest.fn() }
  const graph = jest.fn()
    .mockResolvedValueOnce({ data: [] })
  const missingWarehouse = containerFixture({
    [ContainerRegistrationKeys.QUERY]: { graph },
    [ContainerRegistrationKeys.LOGGER]: logger,
  })
  await expect(provisionBookstore(missingWarehouse, "Store", "STORE_ID")).rejects.toThrow("warehouse-co")

  graph.mockReset()
    .mockResolvedValueOnce({ data: [{ id: "location", name: "warehouse-co", sales_channels: [] }] })
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: [] })
  const createChannel = workflow([{ id: "channel" }])
  const createKey = workflow([{ id: "key" }])
  const linkLocation = workflow()
  const linkKey = workflow()
  jest.mocked(createSalesChannelsWorkflow).mockReturnValue(createChannel as never)
  jest.mocked(createApiKeysWorkflow).mockReturnValue(createKey as never)
  jest.mocked(linkSalesChannelsToStockLocationWorkflow).mockReturnValue(linkLocation as never)
  jest.mocked(linkSalesChannelsToApiKeyWorkflow).mockReturnValue(linkKey as never)
  const container = containerFixture({
    [ContainerRegistrationKeys.QUERY]: { graph },
    [ContainerRegistrationKeys.LOGGER]: logger,
  })
  await provisionSegundazo({ container })
  expect(createChannel.run).toHaveBeenCalledWith({ input: { salesChannelsData: [{
    name: "Segundazo Libros", description: "Segundazo Libros",
  }] } })
  expect(linkLocation.run).toHaveBeenCalledWith({ input: { id: "location", add: ["channel"] } })
  expect(linkKey.run).toHaveBeenCalledWith({ input: { id: "key", add: ["channel"], remove: [] } })

  graph.mockReset()
    .mockResolvedValueOnce({ data: [{ id: "location", name: "warehouse-co", sales_channels: [{ id: "channel" }] }] })
    .mockResolvedValueOnce({ data: [{ id: "channel", name: "Filosófica" }] })
    .mockResolvedValueOnce({ data: [{ id: "key", title: "Filosófica", sales_channels: [{ id: "old" }, { id: "channel" }] }] })
  await provisionFilosofica({ container })
  expect(createSalesChannelsWorkflow).toHaveBeenCalledTimes(1)
  expect(createApiKeysWorkflow).toHaveBeenCalledTimes(1)
  expect(linkSalesChannelsToStockLocationWorkflow).toHaveBeenCalledTimes(1)
  expect(linkKey.run).toHaveBeenLastCalledWith({ input: { id: "key", add: [], remove: ["old"] } })
})

test("a dedicated backend provisions no extra bookstore channel", async () => {
  const logger = { info: jest.fn() }
  const graph = jest.fn()
  const container = containerFixture({
    [ContainerRegistrationKeys.QUERY]: { graph },
    [ContainerRegistrationKeys.LOGGER]: logger,
  })
  const previous = process.env.BOOKSTORE_ID
  process.env.BOOKSTORE_ID = "filosofica"
  try {
    await provisionFilosofica({ container })
    await provisionSegundazo({ container })
  } finally {
    if (previous === undefined) delete process.env.BOOKSTORE_ID
    else process.env.BOOKSTORE_ID = previous
  }
  expect(graph).not.toHaveBeenCalled()
  expect(logger.info).toHaveBeenCalledTimes(2)
  expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("no se crea el canal Filosófica"))
})

test("Literaria's UI texts are seeded only on the shared or Literaria backend", async () => {
  const logger = { info: jest.fn(), error: jest.fn() }
  const graph = jest.fn()
  const container = containerFixture({
    [ContainerRegistrationKeys.QUERY]: { graph },
    [ContainerRegistrationKeys.LOGGER]: logger,
  })
  const previous = process.env.BOOKSTORE_ID
  try {
    process.env.BOOKSTORE_ID = "segundazo-libros"
    await storeUiTextsSeed({ container })
    expect(graph).not.toHaveBeenCalled()
    process.env.BOOKSTORE_ID = "literaria"
    graph.mockResolvedValueOnce({ data: [] })
    await storeUiTextsSeed({ container })
    expect(graph).toHaveBeenCalledTimes(1)
  } finally {
    if (previous === undefined) delete process.env.BOOKSTORE_ID
    else process.env.BOOKSTORE_ID = previous
  }
})

test("local inventory guard installs both functions and both triggers in one transaction", async () => {
  const raw = jest.fn().mockResolvedValue(undefined)
  const db = { transaction: jest.fn(async (callback) => callback({ raw })) }
  await localInventoryGuard({
    container: containerFixture({ [ContainerRegistrationKeys.PG_CONNECTION]: db }),
    args: [],
  })
  expect(db.transaction).toHaveBeenCalledTimes(1)
  expect(raw).toHaveBeenCalledTimes(6)
  const statements = raw.mock.calls.map(([sql]) => sql).join("\n")
  expect(statements).toContain("literaria_guard_local_reservation")
  expect(statements).toContain("literaria_guard_local_stock")
  expect(statements).toContain("CREATE TRIGGER literaria_local_reservation_guard")
  expect(statements).toContain("CREATE TRIGGER literaria_local_stock_guard")
})
