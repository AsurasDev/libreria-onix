import { requireIsbn13 } from "./isbn"

export type LocalSupplySnapshot = {
  isbn: string
  item_code: string
  location_id: string
  warehouse: string
  stocked_quantity: number
  approved_price_cop: number
  approval: string
  acknowledged_fulfilled_quantity?: number
}

export function localSupplyIdentity(input: LocalSupplySnapshot) {
  const isbn = requireIsbn13(input.isbn)
  if (!input.item_code?.trim() || !input.location_id?.trim() || !input.warehouse?.trim() || !input.approval?.trim()) {
    throw new Error("La variante local requiere artículo, bodega, ubicación y aprobación ERP.")
  }
  if (input.acknowledged_fulfilled_quantity !== undefined && (!Number.isSafeInteger(input.acknowledged_fulfilled_quantity) || input.acknowledged_fulfilled_quantity < 0)) {
    throw new Error("Confirmación acumulada de entregas locales inválida.")
  }
  if (!Number.isSafeInteger(input.stocked_quantity) || input.stocked_quantity < 0) {
    throw new Error("El inventario local debe ser entero y no negativo.")
  }
  if (!Number.isFinite(input.approved_price_cop) || input.approved_price_cop <= 0 ||
      Math.abs(input.approved_price_cop * 100 - Math.round(input.approved_price_cop * 100)) > 0.00001) {
    throw new Error("Se requiere precio local COP positivo con máximo dos decimales.")
  }
  return {
    isbn,
    sku: `literaria-local-${isbn}`,
    currency: "cop" as const,
    manage_inventory: true as const,
    allow_backorder: false as const,
    metadata: {
      bookstore_id: "literaria", book_condition: "new", isbn,
      supply_type: "local", erpnext_item_code: input.item_code,
      erpnext_warehouse: input.warehouse, erpnext_local_approval: input.approval,
      delivery_bogota_business_days: 1, delivery_colombia_business_days: 5,
    },
  }
}

export function assertLocalVariantAttachment(input: {
  productIsbn: string
  snapshotIsbn: string
  productStore: unknown
  existingInventoryIds: string[]
  localInventoryId: string
  reservedQuantity: number
  targetQuantity: number
}) {
  if (requireIsbn13(input.productIsbn) !== requireIsbn13(input.snapshotIsbn) || input.productStore !== "literaria") {
    throw new Error("La variante local debe pertenecer al mismo libro de Literaria.")
  }
  if (input.existingInventoryIds.some(id => id !== input.localInventoryId)) {
    throw new Error("No se sustituye ni mezcla el inventario de otra variante.")
  }
  if (!Number.isFinite(input.reservedQuantity) || input.reservedQuantity < 0 || input.targetQuantity < input.reservedQuantity) {
    throw new Error("No se puede reducir el inventario por debajo de sus reservas.")
  }
}
