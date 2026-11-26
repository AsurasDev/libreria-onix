import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { singleBookstore } from "../../../lib/bookstore"

/** Reuse the registered Google callback, remembering the originating sales channel. */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const channels = req.publishable_key_context?.sales_channel_ids ?? []
  // A dedicated backend has its own Google callback and only one storefront to return to.
  const origin = singleBookstore() ? process.env.STOREFRONT_URL
    : process.env.SEGUNDAZO_SALES_CHANNEL_ID && channels.includes(process.env.SEGUNDAZO_SALES_CHANNEL_ID)
    ? process.env.SEGUNDAZO_STOREFRONT_URL : process.env.FILOSOFICA_SALES_CHANNEL_ID && channels.includes(process.env.FILOSOFICA_SALES_CHANNEL_ID)
    ? process.env.FILOSOFICA_STOREFRONT_URL : undefined
  if (!origin || channels.length !== 1) { res.status(400).json({ message: "Librería sin configurar." }); return }
  const result = await req.scope.resolve(Modules.AUTH).authenticate("google", {
    actor_type: "customer", url: req.url, headers: {}, query: {}, body: {}, protocol: req.protocol,
  })
  if (!result.location) { res.status(401).json({ message: "No se pudo iniciar sesión." }); return }
  const state = new URL(result.location).searchParams.get("state")
  if (!state) throw new Error("Google no devolvió estado")
  await req.scope.resolve(Modules.CACHE).set(`bookstore-google:${state}`, new URL(origin).origin, 1200)
  res.setHeader("Cache-Control", "no-store")
  res.json({ location: result.location })
}
