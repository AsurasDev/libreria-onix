import {
  hasPostInitializationColombiaCopPrice,
  inventoryLinksToDismiss,
  retainedCategoryIds,
  shouldReconcileCatalogInventoryItem,
} from "../reconcile-policy"

describe("políticas de conciliación de inventario", () => {
  it("retira todos los enlaces salvo el inventory item autorizado", () => {
    expect(
      inventoryLinksToDismiss(["legacy-a", "authorized", "legacy-b", "legacy-a"], "authorized")
    ).toEqual(["legacy-a", "legacy-b"])
    expect(inventoryLinksToDismiss(["authorized"], "authorized")).toEqual([])
  })

  it("reemplaza categorías gestionadas de autor/editorial y conserva las demás", () => {
    expect(
      retainedCategoryIds([
        { id: "subject", parentHandle: "temas" },
        { id: "old-author", parentHandle: "autores" },
        { id: "old-publisher", entityType: "publisher" },
        { id: "collection", parentHandle: "colecciones" },
      ])
    ).toEqual(["subject", "collection"])
  })

  it("mantiene en cuarentena COP legacy y solo acepta un COP posterior en Colombia", () => {
    const initializedAt = "2026-08-29T10:00:00.000Z"
    expect(
      hasPostInitializationColombiaCopPrice({
        catalogInitializedAt: initializedAt,
        colombiaRegionIds: ["reg-co"],
        prices: [
          {
            amount: 69_000,
            currencyCode: "cop",
            createdAt: "2026-08-20T10:00:00.000Z",
          },
        ],
      })
    ).toBe(false)
    expect(
      hasPostInitializationColombiaCopPrice({
        catalogInitializedAt: initializedAt,
        colombiaRegionIds: ["reg-co"],
        prices: [
          {
            amount: 69_000,
            currencyCode: "COP",
            createdAt: "2026-08-29T11:00:00.000Z",
            rules: [{ attribute: "region_id", value: "reg-co" }],
          },
        ],
      })
    ).toBe(true)
  })

  it("rechaza COP cero, región ajena, región Colombia ambigua o falta de frontera", () => {
    const price = {
      amount: 1,
      currencyCode: "cop",
      createdAt: "2026-08-29T11:00:00.000Z",
    }
    expect(
      hasPostInitializationColombiaCopPrice({
        prices: [{ ...price, amount: 0 }],
        catalogInitializedAt: "2026-08-29T10:00:00.000Z",
        colombiaRegionIds: ["reg-co"],
      })
    ).toBe(false)
    expect(
      hasPostInitializationColombiaCopPrice({
        prices: [
          {
            ...price,
            rules: [{ attribute: "region_id", value: "reg-us" }],
          },
        ],
        catalogInitializedAt: "2026-08-29T10:00:00.000Z",
        colombiaRegionIds: ["reg-co"],
      })
    ).toBe(false)
    expect(
      hasPostInitializationColombiaCopPrice({
        prices: [price],
        catalogInitializedAt: "2026-08-29T10:00:00.000Z",
        colombiaRegionIds: ["reg-co-a", "reg-co-b"],
      })
    ).toBe(false)
    expect(
      hasPostInitializationColombiaCopPrice({
        prices: [price],
        colombiaRegionIds: ["reg-co"],
      })
    ).toBe(false)
  })

  it("recupera inventory items ISBN huérfanos y estados reintentables", () => {
    expect(
      shouldReconcileCatalogInventoryItem({
        sku: "9797553066508",
        productExists: false,
      })
    ).toBe(true)
    expect(
      shouldReconcileCatalogInventoryItem({
        sku: "9797553066508",
        productExists: true,
        productStatus: "awaiting_price",
      })
    ).toBe(true)
    expect(
      shouldReconcileCatalogInventoryItem({
        sku: "9797553066508",
        productExists: true,
        productStatus: "ready",
      })
    ).toBe(true)
    expect(
      shouldReconcileCatalogInventoryItem({
        sku: "no-es-isbn",
        productExists: false,
      })
    ).toBe(false)
  })
})

describe("ERP availability publication gate", () => {
  const { hasErpAvailability } = require("../reconcile-policy")
  it("requires stock or confirmed supplier and lead time", () => {
    expect(hasErpAvailability({ erpnext_mode: "stock", erpnext_stocked_quantity: 0 })).toBe(false)
    expect(hasErpAvailability({ erpnext_mode: "stock", erpnext_stocked_quantity: 2 })).toBe(true)
    expect(hasErpAvailability({ erpnext_mode: "on_demand", erpnext_supplier_available: true })).toBe(false)
    expect(hasErpAvailability({ erpnext_mode: "on_demand", erpnext_supplier_available: true, erpnext_lead_days: 20 })).toBe(true)
    expect(hasErpAvailability({ erpnext_mode: "hybrid", erpnext_stocked_quantity: 1 })).toBe(true)
    expect(hasErpAvailability({ erpnext_mode: "hybrid", erpnext_stocked_quantity: 0, erpnext_supplier_available: false })).toBe(false)
  })
})
