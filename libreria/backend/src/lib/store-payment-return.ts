/** Select from configured storefront origins only; never redirect to a request URL. */
export function storePaymentReturn(input: {
  sessionId: string; channelId: string; literariaChannelId: string; segundazoChannelId?: string
  literariaUrl?: string; segundazoUrl?: string; filosoficaChannelId?: string; filosoficaUrl?: string
}) {
  if (!/^payses_[a-zA-Z0-9]+$/.test(input.sessionId)) throw new Error("Sesión inválida.")
  const origin = input.filosoficaChannelId && input.channelId === input.filosoficaChannelId
    ? input.filosoficaUrl : input.segundazoChannelId && input.channelId === input.segundazoChannelId
    ? input.segundazoUrl : input.channelId === input.literariaChannelId ? input.literariaUrl : undefined
  if (!origin) throw new Error("Falta configurar la URL de retorno de esta librería.")
  const configured = new URL(origin)
  if (configured.protocol !== "https:" || configured.username || configured.password) throw new Error("El retorno requiere un origen HTTPS sin credenciales.")
  const url = new URL("/checkout/mercadopago", configured.origin)
  url.searchParams.set("session_id", input.sessionId)
  return url.toString()
}
