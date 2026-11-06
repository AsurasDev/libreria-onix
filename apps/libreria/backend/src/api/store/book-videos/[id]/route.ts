import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { fetchBookVideos } from "../../../../lib/book-videos"

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  try {
    const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "product", fields: ["id", "metadata", "sales_channels.id"], filters: { id: req.params.id, status: "published" },
    })
    const product = data[0]
    if (!product || !product.sales_channels?.some(channel => channel && req.publishable_key_context?.sales_channel_ids?.includes(channel.id)) || product.metadata?.catalog_sync_status !== "ready") {
      res.status(404).json({ message: "Libro no disponible" }); return
    }
    const id = product.metadata?.directus_book_id
    const videos = typeof id === "string" ? await fetchBookVideos(id) : []
    res.setHeader("Cache-Control", "no-store")
    res.json({ videos })
  } catch {
    req.scope.resolve(ContainerRegistrationKeys.LOGGER).error("No se pudieron consultar los videos editoriales")
    res.status(503).json({ message: "Videos no disponibles temporalmente" })
  }
}
