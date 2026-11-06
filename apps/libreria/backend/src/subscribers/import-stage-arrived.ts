import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import WishlistModuleService from "../modules/wishlist/service"
import { WISHLIST_MODULE } from "../modules/wishlist"
import type { ImportStage } from "../modules/wishlist/models/book-import-stage"
import { ensureWishlistItem, IMPORT_STAGE_CHANGED_EVENT } from "../lib/wishlist"

export const IMPORT_ARRIVED_TEMPLATE = "import-arrived"

/** Configured storefront origins only, as in the Google sign-in and payment return routers. */
export function storefrontFor(channelId: string) {
  if (process.env.FILOSOFICA_SALES_CHANNEL_ID && channelId === process.env.FILOSOFICA_SALES_CHANNEL_ID) {
    return { brand: "Filosófica", url: process.env.FILOSOFICA_STOREFRONT_URL }
  }
  if (process.env.SEGUNDAZO_SALES_CHANNEL_ID && channelId === process.env.SEGUNDAZO_SALES_CHANNEL_ID) {
    return { brand: "Segundazo Libros", url: process.env.SEGUNDAZO_STOREFRONT_URL }
  }
  return { brand: "Literaria", url: process.env.LITERARIA_STOREFRONT_URL }
}

function bookUrl(origin: string | undefined, handle: string | null | undefined) {
  if (!origin || !handle) return null
  try { return new URL(`/producto/${encodeURIComponent(handle)}`, new URL(origin).origin).toString() }
  catch { return null }
}

type Candidate = { id: string; wishlist_id: string; customer_id: string; sales_channel_id: string; updated_at: Date | string }
type Sent = { idempotency_key: string | null; status: string }
type ArrivedProduct = { id: string; title?: string | null; handle?: string | null }
type ArrivedCustomer = { id: string; email?: string | null; first_name?: string | null }

/**
 * One key per arming of the item: re-arming (notify back on) updates the row,
 * so the next arrival is a new e-mail. A failed attempt keeps its key with
 * status "failure", and Medusa would send on it again without recording the
 * result, so each retry takes the next ":retry-n" key instead.
 */
export function arrivalKey(item: Pick<Candidate, "id" | "updated_at">, previous: Sent[]) {
  const base = `import-arrived:${item.id}:${new Date(item.updated_at).getTime()}`
  const attempts = previous.filter(n => n.idempotency_key === base || n.idempotency_key?.startsWith(`${base}:retry-`))
  return {
    key: attempts.length ? `${base}:retry-${attempts.length}` : base,
    delivered: attempts.some(n => n.status === "success"),
  }
}

/**
 * Level-triggered: every save at "local" looks for readers still waiting.
 * notified_at and the idempotency key make each item's e-mail go out once per
 * arming, also across local → camino → local.
 */
export async function notifyImportArrived(container: MedusaContainer, productId: string) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const service: WishlistModuleService = container.resolve(WISHLIST_MODULE)
  // The event may be queued behind a correction: act only on the stage the book has now.
  const [current] = await service.listBookImportStages({ product_id: productId })
  if (current?.stage !== "local") return { sent: 0, skipped: 0, failed: 0 }
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const candidates: Candidate[] = await db("wishlist_item as i").join("wishlist as w", "w.id", "i.wishlist_id")
    .whereNull("i.deleted_at").whereNull("w.deleted_at").whereNull("i.notified_at")
    .where("i.type", "interest").where("i.notify", true).where("i.product_id", productId)
    .select("i.id", "i.wishlist_id", "i.updated_at", "w.customer_id", "w.sales_channel_id")
  if (!candidates.length) return { sent: 0, skipped: 0, failed: 0 }
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const customerIds = [...new Set(candidates.map(c => c.customer_id))]
  const notifications = container.resolve(Modules.NOTIFICATION)
  const [{ data: products }, { data: customers }, previous] = await Promise.all([
    query.graph({ entity: "product", fields: ["id", "title", "handle"], filters: { id: productId } }),
    query.graph({ entity: "customer", fields: ["id", "email", "first_name"], filters: { id: customerIds } }),
    notifications.listNotifications({ template: IMPORT_ARRIVED_TEMPLATE, resource_id: productId, receiver_id: customerIds },
      // The DTO type omits idempotency_key, which the notification model stores and selects.
      { select: ["id", "idempotency_key", "status"], take: null }) as unknown as Promise<Sent[]>,
  ])
  const product = (products as ArrivedProduct[])[0]
  let sent = 0, skipped = 0, failed = 0
  const markNotified = async (item: Candidate) => {
    await db("wishlist_item").where("id", item.id).whereNull("notified_at").update({ notified_at: db.fn.now(), updated_at: db.fn.now() })
    // The arrived book stays at hand in the reader's saved list.
    await ensureWishlistItem(service, item.wishlist_id, productId, "saved")
  }
  for (const item of candidates) {
    const customer = (customers as ArrivedCustomer[]).find((c) => c.id === item.customer_id)
    if (!customer?.email) {
      logger.warn(`Aviso de llegada omitido: el cliente ${item.customer_id} no tiene correo (${item.id}).`)
      skipped++
      continue
    }
    const { key, delivered } = arrivalKey(item, previous)
    if (delivered) {
      // Sent earlier, but the item was not marked: mark it without a second e-mail.
      await markNotified(item)
      continue
    }
    const store = storefrontFor(item.sales_channel_id)
    let notification: { status?: string } | undefined
    try {
      notification = await notifications.createNotifications({
        to: customer.email, channel: "email", template: IMPORT_ARRIVED_TEMPLATE,
        receiver_id: customer.id, resource_id: productId, resource_type: "product", trigger_type: IMPORT_STAGE_CHANGED_EVENT,
        idempotency_key: key,
        data: { customer_name: customer.first_name ?? null, book_title: product?.title ?? null,
          book_url: bookUrl(store.url, product?.handle), store_name: store.brand, store_url: store.url ?? null },
      })
    } catch (error) {
      // Left pending: saving the stage again retries only the readers still waiting.
      logger.error(`No se pudo enviar el aviso de llegada ${item.id}: ${(error as Error).message}`)
      failed++
      continue
    }
    if (notification?.status !== "success") {
      // Nothing was created for this key (a concurrent save took it): the next save settles it.
      logger.warn(`Aviso de llegada sin enviar en esta pasada (${item.id}).`)
      skipped++
      continue
    }
    await markNotified(item)
    sent++
  }
  return { sent, skipped, failed }
}

export default async function importStageArrivedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ product_id?: string; stage?: ImportStage }>) {
  if (data?.stage !== "local" || !data.product_id) return
  await notifyImportArrived(container, data.product_id)
}

export const config: SubscriberConfig = {
  event: IMPORT_STAGE_CHANGED_EVENT,
  context: { subscriberId: "wishlist-import-stage-arrived" },
}
