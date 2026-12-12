import { ContainerRegistrationKeys, Modules, ProductStatus } from "@medusajs/framework/utils"
import {
  createProductsWorkflow,
  updateProductVariantsWorkflow,
  updateProductsWorkflow,
} from "@medusajs/medusa/core-flows"
import { hasAvailableLocalOffer } from "../../../../src/workflows/inventory-book/local-availability"
import { reconcileLocalSupply } from "../../../../src/workflows/inventory-book/reconcile-local-supply"
import {
  determineCatalogStatus,
  fetchAkeneoBook,
  fetchDirectusBookParties,
} from "../../../../src/workflows/inventory-book/sources"
import {
  syncDirectusAuthor,
  syncDirectusPublisher,
} from "../../../../src/workflows/inventory-book/sync-directus-parties"
import { findCurrencyEquivalence } from "../../../../src/modules/currency-equivalence/rates"
import { reconcileInventoryBook } from "../../../../src/workflows/inventory-book/reconcile-inventory-book"

jest.mock("@medusajs/medusa/core-flows", () => ({
  acquireLockStep: jest.fn(),
  createProductsWorkflow: jest.fn(),
  releaseLockStep: jest.fn(),
  updateProductVariantsWorkflow: jest.fn(),
  updateProductsWorkflow: jest.fn(),
}))
jest.mock("../../../../src/workflows/inventory-book/local-availability", () => ({ hasAvailableLocalOffer: jest.fn() }))
jest.mock("../../../../src/workflows/inventory-book/reconcile-local-supply", () => ({ reconcileLocalSupply: jest.fn() }))
jest.mock("../../../../src/workflows/inventory-book/sources", () => ({
  determineCatalogStatus: jest.fn(), fetchAkeneoBook: jest.fn(), fetchDirectusBookParties: jest.fn(),
}))
jest.mock("../../../../src/workflows/inventory-book/sync-directus-parties", () => ({
  syncDirectusAuthor: jest.fn(), syncDirectusPublisher: jest.fn(),
}))
jest.mock("../../../../src/modules/currency-equivalence/rates", () => ({
  convertCurrencyAmount: jest.fn((amount: number, rate: number) => amount * rate),
  findCurrencyEquivalence: jest.fn(),
}))

const isbn = "9788433980830"
const workflow = (result?: unknown) => ({ run: jest.fn().mockResolvedValue(result === undefined ? {} : { result }) })

function fixture(metadata: Record<string, unknown> = {}) {
  const item = { id: "inventory", sku: isbn, metadata }
  const existing = {
    id: "variant", manage_inventory: true,
    prices: [{ amount: 50000, currency_code: "cop", updated_at: "2026-02-01", price_rules: [{ attribute: "region_id", value: "region" }] }],
    inventory_items: [{ inventory: { id: item.id } }],
    product: { id: "product", metadata: { catalog_initialized_at: "2026-01-01", retained: true },
      categories: [{ id: "genre", metadata: {}, parent_category: { handle: "generos" } }] },
  }
  const graph = jest.fn(async ({ entity }: { entity: string }) => {
    if (entity === "product_variant") return { data: [existing] }
    if (entity === "region") return { data: [{ id: "region", currency_code: "cop", countries: [{ iso_2: "co" }] }] }
    if (entity === "store") return { data: [{ id: "store", default_sales_channel_id: "channel",
      default_region_id: "region", default_location_id: "location" }] }
    if (entity === "shipping_profile") return { data: [{ id: "profile", type: "default" }] }
    if (entity === "stock_location") return { data: [{ id: "location", name: "warehouse-co", address: { country_code: "co" } }] }
    if (entity === "sales_channel") return { data: [{ id: "channel" }] }
    if (entity === "product") return { data: [] }
    throw new Error(`Unexpected entity ${entity}`)
  })
  const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
  const inventory = {
    retrieveInventoryItem: jest.fn().mockResolvedValue(item),
    updateInventoryItems: jest.fn(),
    listInventoryLevels: jest.fn().mockResolvedValue([{ stocked_quantity: 1 }]),
  }
  const link = { create: jest.fn(), dismiss: jest.fn() }
  const dependencies: Record<string, unknown> = {
    [ContainerRegistrationKeys.LOGGER]: logger, [ContainerRegistrationKeys.QUERY]: { graph },
    [ContainerRegistrationKeys.LINK]: link, [Modules.INVENTORY]: inventory,
  }
  const container = { resolve: jest.fn((key: string) => dependencies[key]) } as never
  return { container, item, existing, graph, logger, inventory, link }
}

const akeneo = {
  isbn, enabled: true, title: "Pedro Páramo", subtitle: "Una novela", description: "Descripción",
  subjects: ["FBA"], categories: [], cover: { url: "https://covers.test/book.jpg", source: "akeneo" as const },
  pageCount: 160, productForm: "BA", format: "Libro", publicationDate: "2026-01-01", year: 2026,
  language: "Español", country: "CO", salesTerritory: ["CO"], weight: 200, height: 20, width: 13,
  editionType: "Nueva", editionNumber: 1, editionStatement: "Primera", audience: "General",
  genre: "Ficción", collectionSlug: "ficcion", pvpEur: 10,
}
const directus = {
  bookId: "directus-book", author: { id: "author", name: "Juan Rulfo" },
  publisher: { id: "publisher", name: "Editorial" }, assets: [],
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(updateProductVariantsWorkflow).mockReturnValue(workflow() as never)
  jest.mocked(updateProductsWorkflow).mockReturnValue(workflow() as never)
  jest.mocked(createProductsWorkflow).mockReturnValue(workflow() as never)
  jest.mocked(fetchAkeneoBook).mockResolvedValue(akeneo)
  jest.mocked(fetchDirectusBookParties).mockResolvedValue(directus)
  jest.mocked(determineCatalogStatus).mockReturnValue("ready")
  jest.mocked(hasAvailableLocalOffer).mockResolvedValue(false)
  jest.mocked(syncDirectusAuthor).mockResolvedValue("author-category")
  jest.mocked(syncDirectusPublisher).mockResolvedValue("publisher-category")
  jest.mocked(findCurrencyEquivalence).mockResolvedValue({ id: "rate", sourceCurrency: "EUR", targetCurrency: "COP",
    rate: 4500, source: "manual", effectiveAt: "2026-01-01" })
})

test("invalid inventory identity records a bounded catalog error without creating a product", async () => {
  const sample = fixture()
  sample.item.sku = "not-an-isbn"
  const result = await reconcileInventoryBook(sample.container, { inventoryItemId: sample.item.id })
  expect(result).toEqual(expect.objectContaining({ status: "error", inventoryItemId: sample.item.id }))
  expect(sample.inventory.updateInventoryItems).toHaveBeenCalledWith(expect.objectContaining({
    id: sample.item.id, metadata: expect.objectContaining({ catalog_sync_status: "error" }),
  }))
  expect(createProductsWorkflow).not.toHaveBeenCalled()
})

test("local inventory delegates to the canonical local-supply reconciler", async () => {
  const sample = fixture({ supply_type: "local" })
  const delegated = { inventoryItemId: sample.item.id, productId: "product", status: "ready" as const }
  jest.mocked(reconcileLocalSupply).mockResolvedValue(delegated)
  await expect(reconcileInventoryBook(sample.container, { inventoryItemId: sample.item.id })).resolves.toEqual(delegated)
  expect(reconcileLocalSupply).toHaveBeenCalledWith(sample.container, sample.item)
})

test("complete ERP bibliographic data publishes the existing canonical book with owned categories", async () => {
  const sample = fixture({ erpnext_item_code: "ERP-1", erpnext_price_cop: 48000,
    erpnext_price_approval: "approved", erpnext_mode: "stock", erpnext_stocked_quantity: 2 })
  const result = await reconcileInventoryBook(sample.container, { inventoryItemId: sample.item.id })
  expect(result).toEqual({ isbn, inventoryItemId: "inventory", productId: "product", variantId: "variant", status: "ready" })
  const variantWorkflow = jest.mocked(updateProductVariantsWorkflow).mock.results.at(-1)?.value as ReturnType<typeof workflow>
  expect(variantWorkflow.run).toHaveBeenCalledWith({ input: { product_variants: [expect.objectContaining({
    id: "variant", prices: [{ amount: 48000, currency_code: "cop" }], manage_inventory: true,
  })] } })
  const productWorkflow = jest.mocked(updateProductsWorkflow).mock.results.at(-1)?.value as ReturnType<typeof workflow>
  expect(productWorkflow.run).toHaveBeenCalledWith({ input: { products: [expect.objectContaining({
    id: "product", title: "Pedro Páramo", status: ProductStatus.PUBLISHED,
    category_ids: ["genre", "author-category", "publisher-category"],
    metadata: expect.objectContaining({ directus_book_id: "directus-book", sale_price_cop: 48000,
      price_source: "ERPNext: precio aprobado", catalog_sync_status: "ready" }),
  })] } })
  expect(sample.logger.info).toHaveBeenCalledWith(`[inventory-book] ${isbn}: ready.`)
})

test("a native inventory item creates its placeholder and converts the authoritative EUR price", async () => {
  const sample = fixture()
  sample.graph.mockImplementation((async ({ entity }: { entity: string }) => {
    if (entity === "product_variant") return { data: [] }
    if (entity === "region") return { data: [{ id: "region", currency_code: "cop", countries: [{ iso_2: "co" }] }] }
    if (entity === "store") return { data: [{ id: "store", default_sales_channel_id: "channel",
      default_region_id: "region", default_location_id: "location" }] }
    if (entity === "shipping_profile") return { data: [{ id: "profile", type: "default" }] }
    if (entity === "stock_location") return { data: [{ id: "location", name: "warehouse-co", address: { country_code: "co" } }] }
    throw new Error(`Unexpected entity ${entity}`)
  }) as never)
  const create = workflow([{ id: "created-product", metadata: { catalog_initialized_at: "2026-01-01" },
    variants: [{ id: "created-variant" }] }])
  jest.mocked(createProductsWorkflow).mockReturnValue(create as never)
  const result = await reconcileInventoryBook(sample.container, { inventoryItemId: sample.item.id })
  expect(create.run).toHaveBeenCalledWith({ input: { products: [expect.objectContaining({
    title: isbn, handle: isbn, status: ProductStatus.DRAFT, shipping_profile_id: "profile",
    sales_channels: [{ id: "channel" }], variants: [expect.objectContaining({
      sku: isbn, manage_inventory: true, inventory_items: [{ inventory_item_id: "inventory", required_quantity: 1 }],
    })],
  })] } })
  expect(findCurrencyEquivalence).toHaveBeenCalledWith(sample.container, "EUR", "COP")
  const variantWorkflow = jest.mocked(updateProductVariantsWorkflow).mock.results.at(-1)?.value as ReturnType<typeof workflow>
  expect(variantWorkflow.run).toHaveBeenCalledWith({ input: { product_variants: [expect.objectContaining({
    id: "created-variant", prices: [{ amount: 45000, currency_code: "cop" }],
  })] } })
  expect(result).toEqual({ isbn, inventoryItemId: "inventory", productId: "created-product",
    variantId: "created-variant", status: "ready" })
})

test("a Segundazo copy uses its physical condition, inventory images and exclusive store channel", async () => {
  process.env.SEGUNDAZO_SALES_CHANNEL_ID = "secondhand-channel"
  const sample = fixture({ bookstore_id: "segundazo-libros", book_condition: "used", isbn,
    sale_price_cop: 32000, condition_description: "Buen estado",
    inventory_images: [{ file_id: "photo", url: "https://images.test/copy.jpg" }] })
  sample.item.sku = "segundazo-copy"
  sample.inventory.listInventoryLevels.mockResolvedValue([{ stocked_quantity: 1 }])
  const result = await reconcileInventoryBook(sample.container, { inventoryItemId: sample.item.id })
  expect(findCurrencyEquivalence).not.toHaveBeenCalled()
  const productWorkflow = jest.mocked(updateProductsWorkflow).mock.results.at(-1)?.value as ReturnType<typeof workflow>
  expect(productWorkflow.run).toHaveBeenCalledWith({ input: { products: [expect.objectContaining({
    handle: "segundazo-copy", thumbnail: "https://images.test/copy.jpg",
    images: [{ url: "https://images.test/copy.jpg" }], sales_channels: [{ id: "secondhand-channel" }],
    metadata: expect.objectContaining({ bookstore_id: "segundazo-libros", book_condition: "used",
      condition_description: "Buen estado", price_source: "Inventario: ejemplar usado" }),
  })] } })
  expect(result.status).toBe("ready")
  delete process.env.SEGUNDAZO_SALES_CHANNEL_ID
})

test("a Filosófica book takes its philosophy collection from Thema and Literaria keeps its genre", async () => {
  process.env.FILOSOFICA_SALES_CHANNEL_ID = "philosophy-channel"
  const sample = fixture({ bookstore_id: "filosofica", book_condition: "new", isbn,
    erpnext_item_code: "ERP-1", erpnext_price_cop: 48000, erpnext_price_approval: "approved",
    erpnext_mode: "stock", erpnext_stocked_quantity: 1 })
  sample.item.sku = `filosofica-${isbn}`
  sample.existing.product.metadata = { ...sample.existing.product.metadata, collection_slug: "ficcion" } as never
  jest.mocked(fetchAkeneoBook).mockResolvedValue({ ...akeneo, subjects: ["QDHR5", "1KLSC"] })
  await reconcileInventoryBook(sample.container, { inventoryItemId: sample.item.id })
  const productWorkflow = jest.mocked(updateProductsWorkflow).mock.results.at(-1)?.value as ReturnType<typeof workflow>
  expect(productWorkflow.run).toHaveBeenCalledWith({ input: { products: [expect.objectContaining({
    sales_channels: [{ id: "philosophy-channel" }],
    metadata: expect.objectContaining({ bookstore_id: "filosofica", collection_slug: "latinoamericana" }),
  })] } })

  jest.mocked(fetchAkeneoBook).mockResolvedValue({ ...akeneo, subjects: ["FBA"] })
  await reconcileInventoryBook(sample.container, { inventoryItemId: sample.item.id })
  const unmatched = jest.mocked(updateProductsWorkflow).mock.results.at(-1)?.value as ReturnType<typeof workflow>
  expect(unmatched.run).toHaveBeenCalledWith({ input: { products: [expect.objectContaining({
    metadata: expect.objectContaining({ collection_slug: null }),
  })] } })
  delete process.env.FILOSOFICA_SALES_CHANNEL_ID

  const literaria = fixture({ erpnext_item_code: "ERP-1", erpnext_price_cop: 48000,
    erpnext_price_approval: "approved", erpnext_mode: "stock", erpnext_stocked_quantity: 1 })
  jest.mocked(fetchAkeneoBook).mockResolvedValue({ ...akeneo, subjects: ["QDHA"] })
  await reconcileInventoryBook(literaria.container, { inventoryItemId: literaria.item.id })
  const genre = jest.mocked(updateProductsWorkflow).mock.results.at(-1)?.value as ReturnType<typeof workflow>
  expect(genre.run).toHaveBeenCalledWith({ input: { products: [expect.objectContaining({
    metadata: expect.objectContaining({ collection_slug: "ficcion" }),
  })] } })
})

test("an invalid Segundazo physical total persists the error and withdraws the linked product", async () => {
  const sample = fixture({ bookstore_id: "segundazo-libros", book_condition: "used", isbn,
    sale_price_cop: 32000, condition_description: "Buen estado",
    inventory_images: [{ file_id: "photo", url: "https://images.test/copy.jpg" }] })
  sample.item.sku = "segundazo-copy"
  sample.inventory.listInventoryLevels.mockResolvedValue([{ stocked_quantity: 2 }])
  const result = await reconcileInventoryBook(sample.container, { inventoryItemId: sample.item.id })
  expect(result).toEqual(expect.objectContaining({ status: "error", reason: expect.stringContaining("cero o una unidad") }))
  expect(sample.inventory.updateInventoryItems).toHaveBeenCalledWith(expect.objectContaining({
    id: "inventory", metadata: expect.objectContaining({ catalog_sync_status: "error" }),
  }))
  const productCalls = jest.mocked(updateProductsWorkflow).mock.results.flatMap((entry) => {
    const value = entry.value as ReturnType<typeof workflow>
    return value?.run?.mock.calls ?? []
  })
  expect(productCalls.some(([call]) => call.input.products[0].status === ProductStatus.DRAFT)).toBe(true)
  expect(sample.logger.error).toHaveBeenCalledWith(expect.stringContaining("cero o una unidad"))
})

test("source transport failures withdraw the placeholder while preserving a retryable result", async () => {
  const sample = fixture({ erpnext_item_code: "ERP-1" })
  jest.mocked(fetchAkeneoBook).mockRejectedValue(new Error("Akeneo unavailable"))
  const result = await reconcileInventoryBook(sample.container, { inventoryItemId: sample.item.id })
  expect(result).toEqual(expect.objectContaining({ status: "awaiting_sources", reason: "Akeneo unavailable" }))
  expect(result.retryableSourceRead).toBe(false)
  const productWorkflow = jest.mocked(updateProductsWorkflow).mock.results.at(-1)?.value as ReturnType<typeof workflow>
  expect(productWorkflow.run).toHaveBeenCalledWith({ input: { products: [expect.objectContaining({
    id: "product", status: ProductStatus.DRAFT,
    metadata: expect.objectContaining({ catalog_sync_status: "awaiting_sources", catalog_sync_error: "Akeneo unavailable" }),
  })] } })
  expect(sample.logger.warn).toHaveBeenCalled()
})

test("an exhausted recognized source interruption marks the pending result as transport retryable", async () => {
  const sample = fixture({ erpnext_item_code: "ERP-1" })
  const failure = Object.assign(new TypeError("fetch failed"), { cause: { code: "ETIMEDOUT" } })
  jest.mocked(fetchDirectusBookParties).mockRejectedValueOnce(failure)
  const result = await reconcileInventoryBook(sample.container, { inventoryItemId: sample.item.id })
  expect(result).toEqual(expect.objectContaining({ status: "awaiting_sources", retryableSourceRead: true }))
  expect(syncDirectusAuthor).not.toHaveBeenCalled()
  expect(syncDirectusPublisher).not.toHaveBeenCalled()
  expect(sample.inventory.updateInventoryItems).not.toHaveBeenCalled()
})

test("missing approved price and ERP availability remain distinct retry states", async () => {
  const price = fixture({ erpnext_item_code: "ERP-1", erpnext_mode: "stock", erpnext_stocked_quantity: 1 })
  await expect(reconcileInventoryBook(price.container, { inventoryItemId: price.item.id })).resolves.toEqual(
    expect.objectContaining({ status: "awaiting_price", reason: expect.stringContaining("precio aprobado") })
  )
  const availability = fixture({ erpnext_item_code: "ERP-1", erpnext_price_cop: 48000,
    erpnext_price_approval: "approved", erpnext_mode: "stock", erpnext_stocked_quantity: 0 })
  await expect(reconcileInventoryBook(availability.container, { inventoryItemId: availability.item.id })).resolves.toEqual(
    expect.objectContaining({ status: "awaiting_availability", reason: expect.stringContaining("existencias") })
  )
})

test("repairs a stale inventory link, enables inventory management and dismisses legacy links", async () => {
  const sample = fixture({ erpnext_item_code: "ERP-1", erpnext_price_cop: 48000,
    erpnext_price_approval: "approved", erpnext_mode: "stock", erpnext_stocked_quantity: 1 })
  sample.existing.manage_inventory = false
  sample.existing.inventory_items = [{ inventory: { id: "legacy" } }] as never
  sample.inventory.listInventoryLevels.mockResolvedValue([{ reserved_quantity: 0 }] as never)
  sample.link.create.mockImplementation(async () => {
    sample.existing.inventory_items.push({ inventory: { id: sample.item.id } })
  })
  sample.link.dismiss.mockImplementation(async () => {
    sample.existing.inventory_items = sample.existing.inventory_items.filter((entry) => entry.inventory.id !== "legacy")
  })
  await expect(reconcileInventoryBook(sample.container, { inventoryItemId: sample.item.id })).resolves.toEqual(
    expect.objectContaining({ status: "ready" }))
  expect(sample.link.create).toHaveBeenCalled(); expect(sample.link.dismiss).toHaveBeenCalled()
  expect(jest.mocked(updateProductVariantsWorkflow).mock.results.some((entry) => {
    const value = entry.value as ReturnType<typeof workflow>
    return value?.run?.mock.calls.some(([call]) => call.input.product_variants[0].manage_inventory === true)
  })).toBe(true)
})

test("refuses to remove legacy links with reservations and records the bounded error", async () => {
  const sample = fixture()
  sample.existing.inventory_items = [{ inventory: { id: "legacy" } }, { inventory: { id: sample.item.id } }] as never
  sample.inventory.listInventoryLevels.mockResolvedValue([{ reserved_quantity: 1 }] as never)
  const result = await reconcileInventoryBook(sample.container, { inventoryItemId: sample.item.id })
  expect(result).toEqual(expect.objectContaining({ status: "error", reason: expect.stringContaining("reservas activas") }))
  expect(sample.link.dismiss).not.toHaveBeenCalled()
})

test("a used-copy SKU can never replace another copy inventory identity", async () => {
  const sample = fixture({ bookstore_id: "segundazo-libros", book_condition: "used", isbn,
    sale_price_cop: 32000, condition_description: "Good", inventory_images: [{ url: "https://images.test/a.jpg" }] })
  sample.item.sku = "segundazo-copy"
  sample.existing.inventory_items = [{ inventory: { id: "other-copy" } }] as never
  const result = await reconcileInventoryBook(sample.container, { inventoryItemId: sample.item.id })
  expect(result).toEqual(expect.objectContaining({ status: "error", reason: expect.stringContaining("otro ejemplar") }))
})

test("converges when another worker creates the placeholder after a workflow collision", async () => {
  const sample = fixture()
  let variantReads = 0
  sample.graph.mockImplementation((async ({ entity }: { entity: string }) => {
    if (entity === "product_variant") {
      variantReads += 1
      return { data: variantReads === 1 ? [] : [sample.existing] }
    }
    if (entity === "region") return { data: [{ id: "region", currency_code: "cop", countries: [{ iso_2: "co" }] }] }
    if (entity === "store") return { data: [{ id: "store", default_sales_channel_id: "channel", default_region_id: "region", default_location_id: "location" }] }
    if (entity === "shipping_profile") return { data: [{ id: "profile", name: "Libros" }] }
    if (entity === "stock_location") return { data: [{ id: "location", name: "warehouse-co", address: { country_code: "co" } }] }
    throw new Error(`Unexpected entity ${entity}`)
  }) as never)
  jest.mocked(createProductsWorkflow).mockReturnValue({ run: jest.fn().mockRejectedValue({ code: "conflict" }) } as never)
  await expect(reconcileInventoryBook(sample.container, { inventoryItemId: sample.item.id })).resolves.toEqual(
    expect.objectContaining({ productId: "product", status: "ready" }))
  expect(variantReads).toBeGreaterThan(1)
})

test("reports incomplete sources and each non-ERP price prerequisite", async () => {
  const incomplete = fixture()
  jest.mocked(determineCatalogStatus).mockReturnValueOnce("awaiting_sources")
  await expect(reconcileInventoryBook(incomplete.container, { inventoryItemId: incomplete.item.id })).resolves.toEqual(
    expect.objectContaining({ status: "awaiting_sources", reason: expect.stringContaining("aún no están completos") }))

  const missingRate = fixture()
  jest.mocked(findCurrencyEquivalence).mockResolvedValueOnce(null)
  await expect(reconcileInventoryBook(missingRate.container, { inventoryItemId: missingRate.item.id })).resolves.toEqual(
    expect.objectContaining({ status: "awaiting_price", reason: expect.stringContaining("equivalencia") }))

  const used = fixture({ bookstore_id: "segundazo-libros", book_condition: "used", isbn,
    condition_description: "Good", inventory_images: [{ file_id: "photo", url: "https://images.test/a.jpg" }] })
  used.item.sku = "segundazo-copy"; used.inventory.listInventoryLevels.mockResolvedValue([{ stocked_quantity: 1 }])
  await expect(reconcileInventoryBook(used.container, { inventoryItemId: used.item.id })).resolves.toEqual(
    expect.objectContaining({ status: "awaiting_price" }))
})

test("uses the sole shipping profile and safe metadata fallbacks for a new placeholder", async () => {
  const sample = fixture()
  sample.graph.mockImplementation((async ({ entity }: { entity: string }) => {
    if (entity === "product_variant") return { data: [] }
    if (entity === "region") return { data: [{ id: "region", currency_code: "cop", countries: [{ iso_2: "co" }] }] }
    if (entity === "store") return { data: [{ default_sales_channel_id: "channel", default_region_id: "region", default_location_id: "location" }] }
    if (entity === "shipping_profile") return { data: [{ id: "only", type: "custom" }] }
    if (entity === "stock_location") return { data: [{ id: "location", name: "warehouse-co", address: { country_code: "co" } }] }
    throw new Error(`Unexpected entity ${entity}`)
  }) as never)
  const create = workflow([{ id: "new-product", metadata: null, variants: [{ id: "new-variant" }] }])
  jest.mocked(createProductsWorkflow).mockReturnValue(create as never)
  jest.mocked(fetchAkeneoBook).mockResolvedValue({ ...akeneo, enabled: false, subtitle: undefined, description: undefined })
  await expect(reconcileInventoryBook(sample.container, { inventoryItemId: sample.item.id })).resolves.toEqual(
    expect.objectContaining({ status: "ready", productId: "new-product" }))
  const product = (jest.mocked(updateProductsWorkflow).mock.results.at(-1)?.value as ReturnType<typeof workflow>).run.mock.calls[0][0]
  expect(product.input.products[0]).toEqual(expect.objectContaining({ subtitle: null, description: isbn, status: ProductStatus.DRAFT }))
})

test("fails closed when Filosófica has no configured exclusive channel", async () => {
  delete process.env.FILOSOFICA_SALES_CHANNEL_ID
  const sample = fixture({ bookstore_id: "filosofica", book_condition: "new", isbn })
  sample.item.sku = `filosofica-${isbn}`
  const result = await reconcileInventoryBook(sample.container, { inventoryItemId: sample.item.id })
  expect(result).toEqual(expect.objectContaining({ status: "error", reason: expect.stringContaining("canal exclusivo") }))
})

test("a dedicated backend publishes its own books in its default channel and refuses others", async () => {
  process.env.BOOKSTORE_ID = "filosofica"
  delete process.env.FILOSOFICA_SALES_CHANNEL_ID
  try {
    const own = fixture({ bookstore_id: "filosofica", book_condition: "new", isbn })
    own.item.sku = `filosofica-${isbn}`
    expect((await reconcileInventoryBook(own.container, { inventoryItemId: own.item.id })).status).not.toBe("error")
    const productWorkflow = jest.mocked(updateProductsWorkflow).mock.results.at(-1)?.value as ReturnType<typeof workflow>
    expect(productWorkflow.run).toHaveBeenCalledWith({ input: { products: [expect.objectContaining({ sales_channels: [{ id: "channel" }] })] } })

    const foreign = fixture({ bookstore_id: "literaria", book_condition: "new", isbn })
    const result = await reconcileInventoryBook(foreign.container, { inventoryItemId: foreign.item.id })
    expect(result).toEqual(expect.objectContaining({ status: "error", reason: expect.stringContaining("solo publica libros de filosofica") }))
  } finally { delete process.env.BOOKSTORE_ID }
})
