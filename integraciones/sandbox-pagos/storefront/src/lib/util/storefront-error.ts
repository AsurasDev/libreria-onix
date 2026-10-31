/** Translate service errors at the customer-facing boundary; never expose raw diagnostics. */
export function storefrontError(error: unknown): string {
  const text = typeof error === "string" ? error : error instanceof Error ? error.message : ""
  if (/insufficient|not enough|out of stock|inventory/i.test(text)) return "No hay suficientes unidades disponibles. Revisa la cantidad de tu bolsa."
  if (/promo|discount|coupon/i.test(text)) return "No se pudo aplicar el código de descuento. Revisa el código y sus condiciones."
  if (/declined|card_declined/i.test(text)) return "El pago fue rechazado. Revisa los datos o utiliza otro método de pago."
  if (/expired|expiration/i.test(text)) return "La sesión o los datos de pago vencieron. Actualiza la página e inténtalo de nuevo."
  if (/unauthorized|not authenticated|unauthenticated/i.test(text)) return "Inicia sesión para continuar."
  if (/network|fetch|connection|timeout/i.test(text)) return "No pudimos conectar con el servicio. Inténtalo de nuevo."
  if (/invalid.*(email|address)|email.*invalid/i.test(text)) return "Revisa el correo electrónico y la dirección ingresados."
  if (/^(No |Ocurrió |Ingresa |Revisa |Selecciona |La |El |Los |Las |Debes |Falta |Es necesario |Inicia |Tu )/.test(text) && /[áéíóúñ¿]|\b(pudo|puede|encontramos|tienes|pedido|bolsa|dirección|correo|sesión|datos|válido|válida)\b/i.test(text)) return text.replace(/^Error: /, "")
  return "No pudimos completar la operación. Inténtalo de nuevo."
}
