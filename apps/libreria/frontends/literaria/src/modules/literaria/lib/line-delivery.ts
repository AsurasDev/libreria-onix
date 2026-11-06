// Derive delivery from the chosen variant, never from another line of the book.
export function lineDelivery(line: {
  variant_sku?: string | null
  variant?: { sku?: string | null; metadata?: Record<string, unknown> | null } | null
  product?: { metadata?: Record<string, unknown> | null } | null
}, city?: string | null): string {
  const sku = line.variant_sku || line.variant?.sku || ""
  if (/^literaria-local-\d{13}$/.test(sku)) {
    const destination = city?.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()
    if (!destination) return "Inventario local · Bogotá: aproximadamente 1 día hábil; otras ciudades de Colombia: aproximadamente 5 días hábiles."
    const bogota = /^(bogota|bogotadc|bogotadistritocapital)$/.test(destination.replace(/[.,\s]+/g, ""))
    return bogota ? "Inventario local · entrega estimada en Bogotá: aproximadamente 1 día hábil."
      : "Inventario local · entrega estimada: aproximadamente 5 días hábiles en otras ciudades de Colombia."
  }
  const metadata = line.product?.metadata
  if (metadata?.erpnext_supply_origin === "import") return "Celesa · entrega estimada: 15 días hábiles."
  const days = Number(metadata?.erpnext_lead_days)
  return Number.isInteger(days) && days > 0 ? `Entrega estimada: ${days} días hábiles.` : "Plazo de entrega por confirmar según el destino."
}
