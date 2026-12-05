import {
  assertColombiaMigrationOrders,
  assertColombiaOnlySnapshot,
  assertColombiaStoreDefaults,
  buildColombiaStockMigrationPlan,
  COLOMBIA_COMMERCE,
  resumeOrBuildColombiaStockMigrationPlan,
} from "../../../src/lib/colombia-commerce"

const validSnapshot = () => ({
  regions: [{ currencyCode: "cop", countryCodes: ["co"] }],
  storeCurrencyCodes: ["cop"],
  taxCountryCodes: ["co"],
  stockLocations: [{ name: "warehouse-co", countryCode: "co" }],
  fulfillmentSets: [{ serviceZones: [{ countryCodes: ["co"] }] }],
  shippingOptions: [{ countryCodes: ["co"], currencyCodes: ["cop"] }],
  variantPriceCurrencyCodes: ["cop", "cop"],
})

describe("contrato comercial Colombia-only", () => {
  it("fija Colombia, COP y warehouse-co como valores únicos", () => {
    expect(COLOMBIA_COMMERCE).toEqual({
      regionName: "Colombia",
      currencyCode: "cop",
      countryCode: "co",
      warehouseCode: "warehouse-co",
      warehouseCity: "Bogotá",
    })
  })

  it("permite la migración únicamente con orders=0", () => {
    expect(() => assertColombiaMigrationOrders(0)).not.toThrow()
    expect(() => assertColombiaMigrationOrders(1)).toThrow(/orders=0/)
    expect(() => assertColombiaMigrationOrders(25)).toThrow(/orders=0/)
  })

  it("exige defaults de tienda apuntando a Colombia", () => {
    const expected = {
      regionId: "reg-co",
      locationId: "loc-co",
      salesChannelId: "sc-co",
    }
    expect(() =>
      assertColombiaStoreDefaults(
        [
          {
            defaultRegionId: "reg-co",
            defaultLocationId: "loc-co",
            defaultSalesChannelId: "sc-co",
          },
        ],
        expected
      )
    ).not.toThrow()
    expect(() =>
      assertColombiaStoreDefaults(
        [
          {
            defaultRegionId: null,
            defaultLocationId: "loc-co",
            defaultSalesChannelId: "sc-co",
          },
        ],
        expected
      )
    ).toThrow(/defaults de tienda/)
  })

  it("consolida stock e incoming en warehouse-co sin cambiar el inventory item", () => {
    const plan = buildColombiaStockMigrationPlan(
      [
        {
          id: "target-level",
          inventory_item_id: "inventory-isbn",
          location_id: "warehouse-co-id",
          stocked_quantity: 10,
          incoming_quantity: 1,
          reserved_quantity: 0,
        },
        {
          id: "legacy-level",
          inventory_item_id: "inventory-isbn",
          location_id: "warehouse-eu-id",
          stocked_quantity: 4,
          incoming_quantity: 2,
          reserved_quantity: 0,
        },
      ],
      "warehouse-co-id",
      ["warehouse-eu-id"]
    )

    expect(plan.entries).toEqual([
      {
        inventoryItemId: "inventory-isbn",
        sourceLevelIds: ["legacy-level"],
        stockedQuantity: 14,
        incomingQuantity: 3,
      },
    ])
  })

  it("reanuda el plan guardado y no suma dos veces tras una interrupción", () => {
    const stored = {
      version: 1 as const,
      targetLocationId: "warehouse-co-id",
      entries: [
        {
          inventoryItemId: "inventory-isbn",
          sourceLevelIds: ["legacy-level"],
          stockedQuantity: 14,
          incomingQuantity: 3,
        },
      ],
    }
    const resumed = resumeOrBuildColombiaStockMigrationPlan(
      stored,
      [
        {
          id: "target-level",
          inventory_item_id: "inventory-isbn",
          location_id: "warehouse-co-id",
          stocked_quantity: 14,
          incoming_quantity: 3,
          reserved_quantity: 0,
        },
        {
          id: "legacy-level",
          inventory_item_id: "inventory-isbn",
          location_id: "warehouse-eu-id",
          stocked_quantity: 4,
          incoming_quantity: 2,
          reserved_quantity: 0,
        },
      ],
      "warehouse-co-id",
      ["warehouse-eu-id"]
    )

    expect(resumed).toBe(stored)
    expect(resumed.entries[0].stockedQuantity).toBe(14)
  })

  it("rechaza retirar una bodega con reservas activas", () => {
    expect(() =>
      buildColombiaStockMigrationPlan(
        [
          {
            id: "legacy-level",
            inventory_item_id: "inventory-isbn",
            location_id: "warehouse-eu-id",
            stocked_quantity: 4,
            incoming_quantity: 0,
            reserved_quantity: 1,
          },
        ],
        "warehouse-co-id",
        ["warehouse-eu-id"]
      )
    ).toThrow(/reservas activas/)
  })

  it("acepta exclusivamente una región, moneda, país, zona, bodega y envío CO/COP", () => {
    expect(() => assertColombiaOnlySnapshot(validSnapshot())).not.toThrow()
  })

  it.each([
    ["región extra", (snapshot: ReturnType<typeof validSnapshot>) => snapshot.regions.push({ currencyCode: "usd", countryCodes: ["us"] })],
    ["moneda de tienda", (snapshot: ReturnType<typeof validSnapshot>) => snapshot.storeCurrencyCodes.push("eur")],
    ["zona fiscal", (snapshot: ReturnType<typeof validSnapshot>) => snapshot.taxCountryCodes.push("dk")],
    ["bodega extra", (snapshot: ReturnType<typeof validSnapshot>) => snapshot.stockLocations.push({ name: "European Warehouse", countryCode: "dk" })],
    ["zona de servicio", (snapshot: ReturnType<typeof validSnapshot>) => snapshot.fulfillmentSets[0].serviceZones.push({ countryCodes: ["us"] })],
    ["envío extra", (snapshot: ReturnType<typeof validSnapshot>) => snapshot.shippingOptions.push({ countryCodes: ["us"], currencyCodes: ["usd"] })],
    ["precio de variante", (snapshot: ReturnType<typeof validSnapshot>) => snapshot.variantPriceCurrencyCodes.push("eur")],
  ])("rechaza referencias legacy: %s", (_label, mutate) => {
    const snapshot = validSnapshot()
    mutate(snapshot)
    expect(() => assertColombiaOnlySnapshot(snapshot)).toThrow(/Postcondición Colombia-only/)
  })
})
