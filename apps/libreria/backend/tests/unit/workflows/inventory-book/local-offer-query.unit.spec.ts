import type { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { hasAvailableLocalOffer } from "../../../../src/workflows/inventory-book/local-availability"

const isbn = "9788433980830"
function fixture() {
  const item = { id: "inventory", sku: `literaria-local-${isbn}`, metadata: { supply_type: "local", isbn,
    erpnext_local_approval: "approved", erpnext_local_price_cop: 50000 } }
  const variant = { product_id: "product", manage_inventory: true, allow_backorder: false,
    prices: [{ currency_code: "cop", amount: 50000 }], inventory_items: [{ inventory: { id: item.id } }] }
  const graph = jest.fn().mockResolvedValue({ data: [variant] })
  const inventory = { listInventoryItems: jest.fn().mockResolvedValue([item]),
    listInventoryLevels: jest.fn().mockResolvedValue([{ stocked_quantity: 2, reserved_quantity: 1 }]) }
  const container = { resolve: (key: string) => key === ContainerRegistrationKeys.QUERY ? { graph } : inventory } as unknown as MedusaContainer
  return { item, variant, graph, inventory, container }
}

test("a local offer requires one managed identity, one approved COP price and unreserved physical stock", async () => {
  const state = fixture()
  await expect(hasAvailableLocalOffer(state.container, isbn, "product")).resolves.toBe(true)
  expect(state.inventory.listInventoryItems).toHaveBeenCalledWith({ sku: `literaria-local-${isbn}` }, { take: 2 })
  for (const change of [
    { product_id: "other" }, { manage_inventory: false }, { allow_backorder: true },
    { inventory_items: [] }, { inventory_items: [{ inventory: { id: "other" } }] },
    { prices: [] }, { prices: [{ currency_code: "usd", amount: 5 }] },
    { prices: [{ currency_code: "cop", amount: 1 }, { currency_code: "cop", amount: 2 }] },
  ]) {
    const sample = fixture(); sample.graph.mockResolvedValue({ data: [{ ...sample.variant, ...change }] })
    await expect(hasAvailableLocalOffer(sample.container, isbn, "product")).resolves.toBe(false)
  }
})

test("ambiguous inventory and exhausted stock cannot publish a local offer", async () => {
  for (const count of [0, 2]) {
    const state = fixture(); state.inventory.listInventoryItems.mockResolvedValue(Array(count).fill(state.item))
    await expect(hasAvailableLocalOffer(state.container, isbn, "product")).resolves.toBe(false)
  }
  const state = fixture(); state.inventory.listInventoryLevels.mockResolvedValue([{ stocked_quantity: 1, reserved_quantity: 1 }])
  await expect(hasAvailableLocalOffer(state.container, isbn, "product")).resolves.toBe(false)
  state.item.metadata.erpnext_local_approval = ""
  await expect(hasAvailableLocalOffer(state.container, isbn, "product")).resolves.toBe(false)
})

test("before variant creation the approved native snapshot can supply the price", async () => {
  const state = fixture(); state.graph.mockResolvedValue({ data: [] })
  await expect(hasAvailableLocalOffer(state.container, isbn, "product")).resolves.toBe(true)
  state.item.metadata.erpnext_local_price_cop = 0
  await expect(hasAvailableLocalOffer(state.container, isbn, "product")).resolves.toBe(false)
})
