export const COLOMBIA_COMMERCE = {
  regionName: "Colombia",
  currencyCode: "cop",
  countryCode: "co",
  warehouseCode: "warehouse-co",
  warehouseCity: "Bogotá",
} as const

export type ColombiaCommerceSnapshot = {
  regions: Array<{ currencyCode: string; countryCodes: string[] }>
  storeCurrencyCodes: string[]
  taxCountryCodes: string[]
  stockLocations: Array<{ name: string; countryCode: string | null }>
  fulfillmentSets: Array<{
    serviceZones: Array<{ countryCodes: string[] }>
  }>
  shippingOptions: Array<{
    countryCodes: string[]
    currencyCodes: string[]
  }>
  variantPriceCurrencyCodes: string[]
}

export type ColombiaInventoryLevel = {
  id: string
  inventory_item_id: string
  location_id: string
  stocked_quantity: number
  incoming_quantity: number
  reserved_quantity: number
}

export type ColombiaStockMigrationPlan = {
  version: 1
  targetLocationId: string
  entries: Array<{
    inventoryItemId: string
    sourceLevelIds: string[]
    stockedQuantity: number
    incomingQuantity: number
  }>
}

export function assertColombiaStoreDefaults(
  stores: Array<{
    defaultRegionId?: string | null
    defaultLocationId?: string | null
    defaultSalesChannelId?: string | null
  }>,
  expected: {
    regionId: string
    locationId: string
    salesChannelId: string
  }
): void {
  if (!stores.length) {
    throw new Error("Postcondición Colombia-only inválida: no existe tienda.")
  }
  for (const store of stores) {
    if (
      store.defaultRegionId !== expected.regionId ||
      store.defaultLocationId !== expected.locationId ||
      store.defaultSalesChannelId !== expected.salesChannelId
    ) {
      throw new Error(
        "Postcondición Colombia-only inválida: los defaults de tienda no apuntan a región, bodega y canal Colombia."
      )
    }
  }
}

export function assertColombiaMigrationOrders(orderCount: number): void {
  if (orderCount !== 0) {
    throw new Error(
      "Migración Colombia cancelada: la precondición obligatoria es orders=0."
    )
  }
}

export function isColombiaStockMigrationPlan(
  value: unknown,
  targetLocationId: string
): value is ColombiaStockMigrationPlan {
  if (!value || typeof value !== "object") return false
  const plan = value as Partial<ColombiaStockMigrationPlan>
  return (
    plan.version === 1 &&
    plan.targetLocationId === targetLocationId &&
    Array.isArray(plan.entries)
  )
}

export function buildColombiaStockMigrationPlan(
  levels: ColombiaInventoryLevel[],
  targetLocationId: string,
  legacyLocationIds: string[]
): ColombiaStockMigrationPlan {
  const legacySet = new Set(legacyLocationIds)
  const itemIds = new Set(
    levels
      .filter((level) => legacySet.has(level.location_id))
      .map((level) => level.inventory_item_id)
  )
  const entries = [...itemIds].sort().map((inventoryItemId) => {
    const itemLevels = levels.filter(
      (level) =>
        level.inventory_item_id === inventoryItemId &&
        (level.location_id === targetLocationId || legacySet.has(level.location_id))
    )
    const sources = itemLevels.filter((level) => legacySet.has(level.location_id))
    if (sources.some((level) => Number(level.reserved_quantity) !== 0)) {
      throw new Error(
        `No se puede retirar una bodega legacy: ${inventoryItemId} tiene reservas activas.`
      )
    }
    return {
      inventoryItemId,
      sourceLevelIds: sources.map((level) => level.id).sort(),
      stockedQuantity: itemLevels.reduce(
        (sum, level) => sum + Number(level.stocked_quantity),
        0
      ),
      incomingQuantity: itemLevels.reduce(
        (sum, level) => sum + Number(level.incoming_quantity),
        0
      ),
    }
  })
  return { version: 1, targetLocationId, entries }
}

export function resumeOrBuildColombiaStockMigrationPlan(
  stored: unknown,
  levels: ColombiaInventoryLevel[],
  targetLocationId: string,
  legacyLocationIds: string[]
): ColombiaStockMigrationPlan {
  return isColombiaStockMigrationPlan(stored, targetLocationId)
    ? stored
    : buildColombiaStockMigrationPlan(levels, targetLocationId, legacyLocationIds)
}

function normalize(values: string[]): string[] {
  return [...new Set(values.map((value) => value.toLowerCase()))].sort()
}

function assertExact(label: string, actual: string[], expected: string[]): void {
  const normalizedActual = normalize(actual)
  const normalizedExpected = normalize(expected)
  if (JSON.stringify(normalizedActual) !== JSON.stringify(normalizedExpected)) {
    throw new Error(
      `Postcondición Colombia-only inválida (${label}): ${normalizedActual.join(", ") || "vacío"}.`
    )
  }
}

/**
 * Contrato ejecutable de la migración. Mantenerlo separado del script permite
 * probar exactamente las invariantes sin levantar servicios externos.
 */
export function assertColombiaOnlySnapshot(
  snapshot: ColombiaCommerceSnapshot
): void {
  const { countryCode, currencyCode, warehouseCode } = COLOMBIA_COMMERCE

  if (snapshot.regions.length !== 1) {
    throw new Error("Postcondición Colombia-only inválida: debe existir una región.")
  }
  assertExact(
    "moneda de región",
    snapshot.regions.map((region) => region.currencyCode),
    [currencyCode]
  )
  assertExact(
    "país de región",
    snapshot.regions.flatMap((region) => region.countryCodes),
    [countryCode]
  )
  assertExact("moneda de tienda", snapshot.storeCurrencyCodes, [currencyCode])
  assertExact("zona fiscal", snapshot.taxCountryCodes, [countryCode])

  if (
    snapshot.stockLocations.length !== 1 ||
    snapshot.stockLocations[0].name !== warehouseCode ||
    snapshot.stockLocations[0].countryCode?.toLowerCase() !== countryCode
  ) {
    throw new Error(
      `Postcondición Colombia-only inválida: debe existir solo ${warehouseCode} en CO.`
    )
  }

  if (
    snapshot.fulfillmentSets.length !== 1 ||
    snapshot.fulfillmentSets[0].serviceZones.length !== 1
  ) {
    throw new Error(
      "Postcondición Colombia-only inválida: debe existir un fulfillment set con una zona de servicio."
    )
  }
  assertExact(
    "zona de servicio",
    snapshot.fulfillmentSets[0].serviceZones[0].countryCodes,
    [countryCode]
  )

  if (snapshot.shippingOptions.length !== 1) {
    throw new Error(
      "Postcondición Colombia-only inválida: debe existir una opción de envío."
    )
  }
  assertExact(
    "país de envío",
    snapshot.shippingOptions[0].countryCodes,
    [countryCode]
  )
  assertExact(
    "moneda de envío",
    snapshot.shippingOptions[0].currencyCodes,
    [currencyCode]
  )

  const legacyVariantCurrencies = normalize(
    snapshot.variantPriceCurrencyCodes.filter(
      (candidate) => candidate.toLowerCase() !== currencyCode
    )
  )
  if (legacyVariantCurrencies.length) {
    throw new Error(
      `Postcondición Colombia-only inválida (precios de variante): ${legacyVariantCurrencies.join(", ")}.`
    )
  }
}
