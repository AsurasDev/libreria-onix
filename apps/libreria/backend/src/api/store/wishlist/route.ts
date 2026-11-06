import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import WishlistModuleService from "../../../modules/wishlist/service"
import { WISHLIST_MODULE } from "../../../modules/wishlist"
import { addWishlistItemWorkflow } from "../../../workflows/add-wishlist-item"
import { resolveBookOrigins } from "../../../lib/book-origin"
import { countInterest, isWishlistItemType, productIdParam, requestChannel, type ChannelProduct } from "../../../lib/wishlist"

type WishlistProduct = ChannelProduct & { title: string; handle: string; thumbnail?: string | null }

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const channelId = requestChannel(req)
  const type = req.query.type
  if (type !== undefined && !isWishlistItemType(type)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Lista inválida.")
  const offset = Number(req.query.offset ?? 0)
  if (!Number.isSafeInteger(offset) || offset < 0) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Página inválida.")
  const service: WishlistModuleService = req.scope.resolve(WISHLIST_MODULE)
  const [wishlist] = await service.listWishlists({ customer_id: req.auth_context.actor_id, sales_channel_id: channelId })
  const [items, count] = wishlist ? await service.listAndCountWishlistItems({ wishlist_id: wishlist.id, ...(type ? { type } : {}) }, { take: 100, skip: offset, order: { created_at: "DESC" } }) : [[], 0]
  const ids = [...new Set(items.map(item => item.product_id))]
  const { data } = ids.length ? await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product", fields: ["id", "title", "handle", "thumbnail", "metadata", "status", "sales_channels.id"], filters: { id: ids },
  }) : { data: [] }
  const products = (data as WishlistProduct[]).filter((p) => p.status === "published" && p.sales_channels?.some((c) => c?.id === channelId))
  const origins = await resolveBookOrigins(req.scope, channelId, products)
  const imported = products.filter((p) => origins.get(p.id)?.origin === "import").map((p) => p.id as string)
  const counts = imported.length ? await countInterest(req.scope, channelId, imported) : {}
  res.setHeader("Cache-Control", "private, no-store")
  res.json({ items: items.map(item => {
    const product = products.find((p) => p.id === item.product_id)
    const origin = origins.get(item.product_id)
    return { id: item.id, product_id: item.product_id, type: item.type, notify: item.notify, notified_at: item.notified_at, created_at: item.created_at,
      // An unpublished book stays listed so the reader can still remove it.
      product: product ? { id: product.id, title: product.title, handle: product.handle, thumbnail: product.thumbnail, metadata: { author: product.metadata?.author ?? null } } : null,
      origin: origin?.origin ?? null, stage: origin?.stage ?? null, interest: origin?.interest ?? false, count: counts[item.product_id] ?? 0 }
  }), count, offset, limit: 100 })
}

export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const body = (req.body ?? {}) as { product_id?: unknown; type?: unknown; notify?: unknown }
  const productId = productIdParam(body.product_id)
  if (!isWishlistItemType(body.type)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Lista inválida.")
  if (body.notify !== undefined && typeof body.notify !== "boolean") throw new MedusaError(MedusaError.Types.INVALID_DATA, "Aviso inválido.")
  const channelId = requestChannel(req)
  const { result } = await addWishlistItemWorkflow(req.scope).run({ input: {
    customer_id: req.auth_context.actor_id, sales_channel_id: channelId, product_id: productId, type: body.type, notify: body.notify,
  } })
  const interestCount = body.type === "interest" ? (await countInterest(req.scope, channelId, [productId]))[productId] ?? 0 : null
  res.setHeader("Cache-Control", "private, no-store")
  res.status(200).json({ item: result, interest_count: interestCount })
}
