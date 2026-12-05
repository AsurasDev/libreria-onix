import { localSupplyIdentity, assertLocalVariantAttachment } from "../../../../src/workflows/inventory-book/local-supply-policy"
const snapshot = { isbn: "9788432251436", item_code: "9788432251436", location_id: "local-co", warehouse: "Bodega", stocked_quantity: 2, approved_price_cop: 45000, approval: "LOCAL-IMP-1" }
const attachment = { productIsbn: snapshot.isbn, snapshotIsbn: snapshot.isbn, productStore: "literaria", existingInventoryIds: ["local"], localInventoryId: "local", reservedQuantity: 1, targetQuantity: 2 }
describe("local supply boundary", () => {
  it("keeps a separate SKU and physical stock without FX or backorders", () => {
    const value = localSupplyIdentity(snapshot)
    expect(value.sku).toBe("literaria-local-9788432251436")
    expect(value.currency).toBe("cop")
    expect(value.allow_backorder).toBe(false)
  })
  it.each([-1, 0.5, Infinity])("rejects invalid stock %s", stocked_quantity => {
    expect(() => localSupplyIdentity({ ...snapshot, stocked_quantity })).toThrow()
  })
  it.each([0, NaN, Infinity, 1.001])("rejects invalid price %s", approved_price_cop => {
    expect(() => localSupplyIdentity({ ...snapshot, approved_price_cop })).toThrow()
  })
  it("refuses mixed inventory, another book and reductions below reservation", () => {
    expect(() => assertLocalVariantAttachment(attachment)).not.toThrow()
    expect(() => assertLocalVariantAttachment({ ...attachment, existingInventoryIds: ["celesa"] })).toThrow()
    expect(() => assertLocalVariantAttachment({ ...attachment, productStore: "filosofica" })).toThrow()
    expect(() => assertLocalVariantAttachment({ ...attachment, targetQuantity: 0 })).toThrow()
  })
})
