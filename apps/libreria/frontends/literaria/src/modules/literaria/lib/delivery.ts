/** Business-day lead times quoted across the store (local stock and Celesa imports). */
export const LEAD_DAYS = { localBogota: 1, localOther: 5, import: 15 } as const

type Supply = { stock: number; allowBackorder?: boolean; leadDays?: number; supplyOrigin?: string; supplyType?: "local" | "supplier" }

export function bookDelivery(book: Supply, quantity = 1, city?: string) {
  if (book.supplyType === "local") {
    const place = city?.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()
    const bogota = place && /^(bogota|bogotadc|bogotadistritocapital)$/.test(place.replace(/[.,\s]+/g, ""))
    const detail = !place ? "Entrega local estimada: Bogotá aproximadamente 1 día hábil; otras ciudades de Colombia aproximadamente 5 días hábiles."
      : bogota ? "Entrega local estimada: aproximadamente 1 día hábil en Bogotá."
      : "Entrega local estimada: aproximadamente 5 días hábiles en otras ciudades de Colombia."
    return { label: book.stock >= quantity ? `Inventario local · ${book.stock} disponibles` : "Inventario local agotado para la cantidad seleccionada", detail, inStock: book.stock >= quantity }
  }
  const pending = Math.max(0, quantity - book.stock)
  if (!pending) return { label: `En stock · ${book.stock} disponibles`, detail: "Disponible en nuestro almacén. El plazo de envío se confirma según el destino.", inStock: true }
  if (!book.allowBackorder) return { label: "Agotado para la cantidad seleccionada", detail: "Sin plazo de entrega confirmado.", inStock: false }
  const label = book.supplyOrigin === "import" ? "Importación bajo demanda" : "Bajo pedido"
  const eta = book.leadDays && book.leadDays > 0 ? `Entrega estimada: ${book.leadDays} días hábiles.` : "Plazo de entrega por confirmar."
  const origin = book.supplyOrigin === "import" ? "Se importa del proveedor después de realizar tu pedido." : "Se solicita al proveedor después de realizar tu pedido."
  return { label, detail: `${eta} ${origin}${book.stock > 0 ? ` ${pending} ejemplar(es) de la cantidad seleccionada requieren pedido al proveedor.` : ""}`, inStock: false }
}
