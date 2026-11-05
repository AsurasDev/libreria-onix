import type { MedusaContainer } from "@medusajs/framework"
import type { CreateProductOptionValueDTO, IInventoryService, IProductModuleService } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createProductVariantsWorkflow, updateProductVariantsWorkflow } from "@medusajs/medusa/core-flows"
import { localSupplyIdentity, assertLocalVariantAttachment } from "./local-supply-policy"
import type { ReconcileInventoryBookResult } from "./types"

// Campos de metadata ERP que se leen aquí; llegan sin validar y localSupplyIdentity
// los comprueba antes de usarlos.
type LocalSupplyMetadata = {
  isbn: string
  erpnext_item_code: string
  erpnext_warehouse: string
  erpnext_local_location_id: string
  erpnext_stocked_quantity: number
  erpnext_local_price_cop: number
  erpnext_local_approval: string
}

// Attach to the approved canonical book; never create a second product.
export async function reconcileLocalSupply(container: MedusaContainer, item: {
  id: string; sku: string | null; metadata?: Record<string, unknown> | null
}): Promise<ReconcileInventoryBookResult> {
  const m = (item.metadata ?? {}) as LocalSupplyMetadata
  const identity = localSupplyIdentity({ isbn: m.isbn, item_code: m.erpnext_item_code,
    warehouse: m.erpnext_warehouse, location_id: m.erpnext_local_location_id,
    stocked_quantity: m.erpnext_stocked_quantity, approved_price_cop: m.erpnext_local_price_cop,
    approval: m.erpnext_local_approval })
  if (item.sku !== identity.sku) throw new Error("SKU local incompatible con ISBN.")
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: bases } = await query.graph({ entity: "product_variant",
    fields: ["id", "product.id", "product.metadata", "product.status", "product.options.id", "product.options.title"],
    filters: { sku: identity.isbn } })
  const base = bases[0]?.product
  if (!base || base.status !== "published" || base.metadata?.catalog_sync_status !== "ready") {
    return { inventoryItemId: item.id, status: "awaiting_sources", reason: "El libro canónico aún no está publicado y aprobado." }
  }
  const { data: matches } = await query.graph({ entity: "product_variant",
    fields: ["id", "product_id", "inventory_items.inventory.id"], filters: { sku: identity.sku } })
  const variant = matches[0]
  let variantId = variant?.id
  if (variant && variant.product_id !== base.id) throw new Error("SKU local asociado a otro producto.")
  if (variant && (variant.inventory_items?.length !== 1 || variant.inventory_items?.[0]?.inventory?.id !== item.id)) {
    throw new Error("La variante local no tiene un único enlace a su inventario propio.")
  }
  const inventory: IInventoryService = container.resolve(Modules.INVENTORY)
  const levels = await inventory.listInventoryLevels({ inventory_item_id: item.id }, { take: 1000 })
  assertLocalVariantAttachment({ productIsbn: typeof base.metadata.isbn === "string" ? base.metadata.isbn : "", snapshotIsbn: identity.isbn,
    productStore: base.metadata.bookstore_id ?? "literaria", localInventoryId: item.id,
    existingInventoryIds: variant?.inventory_items?.map((link) => link!.inventory!.id) ?? [],
    reservedQuantity: levels.reduce((sum: number, level) => sum + Number(level.reserved_quantity ?? 0), 0),
    targetQuantity: m.erpnext_stocked_quantity })
  const metadata = { ...identity.metadata, inventory_item_id: item.id }
  if (!variant) {
    if (base.options?.length !== 1 || base.options[0].title !== "Formato") {
      throw new Error("Revisar opciones del producto antes de añadir inventario local.")
    }
    const product: IProductModuleService = container.resolve(Modules.PRODUCT)
    const values = await product.listProductOptionValues({ option_id: base.options[0].id, value: "Inventario local" })
    // El módulo acepta option_id al crear el valor, pero CreateProductOptionValueDTO no lo declara.
    if (!values.length) await product.createProductOptionValues({ option_id: base.options[0].id, value: "Inventario local" } as CreateProductOptionValueDTO)
    const { result } = await createProductVariantsWorkflow(container).run({ input: { product_variants: [{
      product_id: base.id, sku: identity.sku, title: "Inventario local", options: { Formato: "Inventario local" },
      manage_inventory: true, allow_backorder: false, metadata,
      prices: [{ currency_code: "cop", amount: m.erpnext_local_price_cop }],
      inventory_items: [{ inventory_item_id: item.id, required_quantity: 1 }],
    }] } })
    variantId = result[0].id
  } else {
    await updateProductVariantsWorkflow(container).run({ input: { product_variants: [{ id: variant.id,
      manage_inventory: true, allow_backorder: false, metadata,
      prices: [{ currency_code: "cop", amount: m.erpnext_local_price_cop }],
    }] } })
  }
  return { inventoryItemId: item.id, productId: base.id, variantId, isbn: identity.isbn, status: "ready" }
}
