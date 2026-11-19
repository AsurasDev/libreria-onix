import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createProductVariantsWorkflow, updateProductVariantsWorkflow } from "@medusajs/medusa/core-flows"
import { reconcileLocalSupply } from "../../../../src/workflows/inventory-book/reconcile-local-supply"

jest.mock("@medusajs/medusa/core-flows", () => ({
  createProductVariantsWorkflow: jest.fn(), updateProductVariantsWorkflow: jest.fn(),
}))

const isbn = "9788433980830"
const sku = `literaria-local-${isbn}`
const metadata = { isbn, erpnext_item_code: "ERP-1", erpnext_warehouse: "warehouse-co",
  erpnext_local_location_id: "location", erpnext_stocked_quantity: 2,
  erpnext_local_price_cop: 45000, erpnext_local_approval: "approved" }
const workflow = (result?: unknown) => ({ run: jest.fn().mockResolvedValue(result === undefined ? {} : { result }) })

function fixture(baseOverrides: Record<string, unknown> = {}, matches: unknown[] = []) {
  const item = { id: "local-inventory", sku, metadata }
  const base = { id: "product", status: "published", metadata: { isbn, catalog_sync_status: "ready", bookstore_id: "literaria" },
    options: [{ id: "format", title: "Formato" }], ...baseOverrides }
  const graph = jest.fn()
    .mockResolvedValueOnce({ data: [{ product: base }] })
    .mockResolvedValueOnce({ data: matches })
  const inventory = { listInventoryLevels: jest.fn().mockResolvedValue([{ reserved_quantity: 0 }]) }
  const product = { listProductOptionValues: jest.fn().mockResolvedValue([]), createProductOptionValues: jest.fn() }
  const dependencies: Record<string, unknown> = {
    [ContainerRegistrationKeys.QUERY]: { graph }, [Modules.INVENTORY]: inventory, [Modules.PRODUCT]: product,
  }
  const container = { resolve: jest.fn((key: string) => dependencies[key]) } as never
  return { container, item, base, graph, inventory, product }
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(createProductVariantsWorkflow).mockReturnValue(workflow([{ id: "local-variant" }]) as never)
  jest.mocked(updateProductVariantsWorkflow).mockReturnValue(workflow() as never)
})

test("local supply waits for a published and catalog-approved canonical product", async () => {
  for (const base of [undefined, { status: "draft" }, { status: "published", metadata: { catalog_sync_status: "pending" } }]) {
    const sample = fixture(base ?? {})
    if (base === undefined) sample.graph.mockReset().mockResolvedValueOnce({ data: [] })
    await expect(reconcileLocalSupply(sample.container, sample.item)).resolves.toEqual(expect.objectContaining({
      inventoryItemId: sample.item.id, status: "awaiting_sources",
    }))
  }
})

test("new local supply creates its option value and one attached priced variant", async () => {
  const sample = fixture()
  const result = await reconcileLocalSupply(sample.container, sample.item)
  expect(sample.product.createProductOptionValues).toHaveBeenCalledWith({ option_id: "format", value: "Inventario local" })
  const create = jest.mocked(createProductVariantsWorkflow).mock.results[0].value as ReturnType<typeof workflow>
  expect(create.run).toHaveBeenCalledWith({ input: { product_variants: [expect.objectContaining({
    product_id: "product", sku, manage_inventory: true, allow_backorder: false,
    prices: [{ currency_code: "cop", amount: 45000 }],
    inventory_items: [{ inventory_item_id: "local-inventory", required_quantity: 1 }],
  })] } })
  expect(result).toEqual({ inventoryItemId: "local-inventory", productId: "product", variantId: "local-variant",
    isbn, status: "ready" })
})

test("existing local supply updates only its own uniquely linked variant", async () => {
  const variant = { id: "local-variant", product_id: "product",
    inventory_items: [{ inventory: { id: "local-inventory" } }] }
  const sample = fixture({}, [variant])
  sample.product.listProductOptionValues.mockResolvedValue([{ id: "existing" }])
  await expect(reconcileLocalSupply(sample.container, sample.item)).resolves.toEqual(expect.objectContaining({
    variantId: "local-variant", status: "ready",
  }))
  const update = jest.mocked(updateProductVariantsWorkflow).mock.results[0].value as ReturnType<typeof workflow>
  expect(update.run).toHaveBeenCalledWith({ input: { product_variants: [expect.objectContaining({
    id: "local-variant", prices: [{ currency_code: "cop", amount: 45000 }],
  })] } })
  expect(createProductVariantsWorkflow).not.toHaveBeenCalled()
})

test("local supply rejects mismatched identity, product ownership, links and product options", async () => {
  const wrongSku = fixture(); wrongSku.item.sku = `literaria-local-9780306406157`
  await expect(reconcileLocalSupply(wrongSku.container, wrongSku.item)).rejects.toThrow("SKU local incompatible")

  const foreign = fixture({}, [{ id: "variant", product_id: "other", inventory_items: [{ inventory: { id: "local-inventory" } }] }])
  await expect(reconcileLocalSupply(foreign.container, foreign.item)).rejects.toThrow("otro producto")
  const linked = fixture({}, [{ id: "variant", product_id: "product", inventory_items: [] }])
  await expect(reconcileLocalSupply(linked.container, linked.item)).rejects.toThrow("único enlace")
  const options = fixture({ options: [{ id: "wrong", title: "Edition" }] })
  await expect(reconcileLocalSupply(options.container, options.item)).rejects.toThrow("Revisar opciones")
})
