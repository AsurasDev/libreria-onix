import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { singleBookstore } from "../../../../lib/bookstore"
export const AUTHENTICATE = false
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const state = req.query.state
  res.setHeader("Cache-Control", "no-store")
  if (typeof state !== "string" || !/^[a-f0-9]{64}$/.test(state)) { res.status(400).json({ destination: null }); return }
  const origin = await req.scope.resolve(Modules.CACHE).get<string>(`bookstore-google:${state}`)
  const allowed = (singleBookstore() ? [process.env.STOREFRONT_URL] : [process.env.SEGUNDAZO_STOREFRONT_URL, process.env.FILOSOFICA_STOREFRONT_URL])
    .filter(Boolean).map(u => new URL(u!).origin)
  res.json({ destination: origin && allowed.includes(origin) ? new URL('/auth/google/callback', origin).toString() : null })
}
