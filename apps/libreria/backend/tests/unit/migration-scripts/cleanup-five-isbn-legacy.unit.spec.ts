import { ContainerRegistrationKeys, Modules, ProductStatus } from "@medusajs/framework/utils"
import { updateProductsWorkflow, updateProductVariantsWorkflow } from "@medusajs/medusa/core-flows"
import cleanupFiveIsbnLegacy from "../../../src/migration-scripts/cleanup-five-isbn-legacy"
import colombiaOnlyCommerce from "../../../src/migration-scripts/colombia-only-commerce"
import {
  LEGACY_CATALOG_CLEANUP_CONFIRMATION,
  LEGACY_CATALOG_ISBNS,
} from "../../../src/lib/legacy-catalog-cleanup"

jest.mock("@medusajs/medusa/core-flows", () => ({
  acquireLockStep: jest.fn(), createProductsWorkflow: jest.fn(), releaseLockStep: jest.fn(),
  updateProductsWorkflow: jest.fn(), updateProductVariantsWorkflow: jest.fn(),
}))
jest.mock("../../../src/migration-scripts/colombia-only-commerce", () => ({ __esModule: true, default: jest.fn() }))

const workflow = () => ({ run: jest.fn().mockResolvedValue({}) })

function fixture(options: { reserved?: boolean; refreshCorrect?: boolean; duplicate?: boolean; noItem?: boolean;
  multipleItems?: boolean; multipleProductVariants?: boolean; alreadyClean?: boolean } = {}) {
  const isbn = LEGACY_CATALOG_ISBNS[0]
  const item = { id: `item-${isbn}`, sku: isbn }
  const variant = { id: "variant", sku: isbn, manage_inventory: options.alreadyClean ? true : false,
    prices: options.alreadyClean ? [] : [{ id: "price" }],
    inventory_items: [{ inventory: { id: options.alreadyClean ? item.id : "stale" } }],
    product: { id: "product", metadata: { retained: true }, variants: options.multipleProductVariants ? [{ id: "variant" },{id:"other"}] : [{ id: "variant" }] } }
  const graph = jest.fn(async ({ entity, fields }: { entity: string; fields: string[] }) => {
    if (entity === "order") return { data: [] }
    if (entity === "product_variant" && fields.length === 1) return { data: [{
      inventory_items: options.refreshCorrect === false ? [{ inventory: { id: "stale" } }] : [{ inventory: { id: item.id } }],
    }] }
    if (entity === "product_variant") return { data: options.duplicate ? [variant, { ...variant, id: "duplicate" }] : [variant] }
    throw new Error(`Unexpected entity ${entity}`)
  })
  const inventory = {
    listInventoryItems: jest.fn(async ({ sku }: { sku: string }) => options.noItem ? [] : options.multipleItems
      ? [{ id: `item-${sku}`, sku },{id:`other-${sku}`,sku}] : [{ id: `item-${sku}`, sku }]),
    listInventoryLevels: jest.fn().mockResolvedValue(options.reserved ? [{ reserved_quantity: 1 }] : []),
    updateInventoryItems: jest.fn(),
  }
  const pricing = { removePrices: jest.fn() }
  const link = { create: jest.fn(), dismiss: jest.fn() }
  const logger = { info: jest.fn() }
  const dependencies: Record<string, unknown> = {
    [ContainerRegistrationKeys.QUERY]: { graph }, [ContainerRegistrationKeys.LOGGER]: logger,
    [ContainerRegistrationKeys.LINK]: link, [Modules.INVENTORY]: inventory, [Modules.PRICING]: pricing,
  }
  const container = { resolve: jest.fn((key: string) => dependencies[key]) } as never
  return { container, isbn, item, variant, graph, inventory, pricing, link, logger }
}

beforeEach(() => {
  jest.clearAllMocks()
  process.env.LEGACY_CATALOG_CLEANUP_CONFIRM = LEGACY_CATALOG_CLEANUP_CONFIRMATION
  process.env.LEGACY_CATALOG_BACKUP_REFERENCE = "backup-test"
  jest.mocked(updateProductsWorkflow).mockReturnValue(workflow() as never)
  jest.mocked(updateProductVariantsWorkflow).mockReturnValue(workflow() as never)
  jest.mocked(colombiaOnlyCommerce).mockResolvedValue(undefined)
})

afterEach(() => {
  delete process.env.LEGACY_CATALOG_CLEANUP_CONFIRM
  delete process.env.LEGACY_CATALOG_BACKUP_REFERENCE
})

test("authorized cleanup normalizes inventory, removes stale links and withdraws the legacy product", async () => {
  const sample = fixture()
  await cleanupFiveIsbnLegacy({ container: sample.container })
  expect(colombiaOnlyCommerce).toHaveBeenCalledWith({ container: sample.container })
  expect(sample.inventory.updateInventoryItems).toHaveBeenCalledTimes(5)
  expect(sample.pricing.removePrices).toHaveBeenCalledWith(["price"])
  expect(sample.link.create).toHaveBeenCalledWith({
    [Modules.PRODUCT]: { variant_id: "variant" },
    [Modules.INVENTORY]: { inventory_item_id: sample.item.id },
    data: { required_quantity: 1 },
  })
  expect(sample.link.dismiss).toHaveBeenCalledWith([{
    [Modules.PRODUCT]: { variant_id: "variant" },
    [Modules.INVENTORY]: { inventory_item_id: "stale" },
  }])
  const variantWorkflow = jest.mocked(updateProductVariantsWorkflow).mock.results[0].value as ReturnType<typeof workflow>
  expect(variantWorkflow.run).toHaveBeenCalledWith({ input: { product_variants: [{ id: "variant", manage_inventory: true }] } })
  const productWorkflow = jest.mocked(updateProductsWorkflow).mock.results[0].value as ReturnType<typeof workflow>
  expect(productWorkflow.run).toHaveBeenCalledWith({ input: { products: [expect.objectContaining({
    id: "product", status: ProductStatus.DRAFT,
    metadata: expect.objectContaining({ isbn: sample.isbn, inventory_item_id: sample.item.id,
      catalog_sync_status: "pending", legacy_catalog_cleanup: expect.objectContaining({ backup_reference: "backup-test" }) }),
  })] } })
})

test("cleanup refuses ambiguous products, reserved stale inventory and a non-exclusive final link", async () => {
  await expect(cleanupFiveIsbnLegacy({ container: fixture({ duplicate: true }).container })).rejects.toThrow("2 variantes")
  await expect(cleanupFiveIsbnLegacy({ container: fixture({ reserved: true }).container })).rejects.toThrow("reservas")
  await expect(cleanupFiveIsbnLegacy({ container: fixture({ refreshCorrect: false }).container })).rejects.toThrow("exclusivamente")
  await expect(cleanupFiveIsbnLegacy({ container: fixture({ multipleItems: true }).container })).rejects.toThrow("inventory items")
  await expect(cleanupFiveIsbnLegacy({ container: fixture({ multipleProductVariants: true }).container })).rejects.toThrow("más de una variante")
})

test("cleanup supports absent inventory and already normalized links", async () => {
  const absent=fixture({noItem:true});await cleanupFiveIsbnLegacy({container:absent.container})
  expect(absent.inventory.updateInventoryItems).not.toHaveBeenCalled()
  expect(absent.link.create).not.toHaveBeenCalled()
  const clean=fixture({alreadyClean:true});await cleanupFiveIsbnLegacy({container:clean.container})
  expect(clean.pricing.removePrices).not.toHaveBeenCalled()
  expect(clean.link.create).not.toHaveBeenCalled();expect(clean.link.dismiss).not.toHaveBeenCalled()
  expect(updateProductVariantsWorkflow).not.toHaveBeenCalled()
})
