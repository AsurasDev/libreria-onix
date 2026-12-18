import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { IInventoryService } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { verifyAkeneoMedusaIngestToken, verifyAkeneoWebhookSignature } from "./verify-signature"
import {
  AkeneoCategoryResource,
  AkeneoEventOutcome,
  AkeneoProductResource,
  AkeneoWebhookEvent,
  AkeneoWebhookPayload,
} from "../../../../workflows/akeneo-sync/types"
import { unpublishProduct } from "../../../../workflows/akeneo-sync/sync-product"
import { syncCategory, unpublishCategory } from "../../../../workflows/akeneo-sync/sync-category"
import { DependencyTimeoutError } from "../../../../workflows/akeneo-sync/retry-until-dependency"
import { enqueueAkeneoProductUpdates, signalAkeneoProductUpdates } from "../../../../workflows/akeneo-sync/product-update-inbox"
import { reconcileInventoryBookWorkflow } from "../../../../workflows/inventory-book"
import { isValidIsbn13 } from "../../../../workflows/inventory-book/isbn"

async function reconcileExistingInventoryBook(
  container: MedusaRequest["scope"],
  resource: AkeneoProductResource
): Promise<void> {
  const inventory: IInventoryService = container.resolve(Modules.INVENTORY)
  const take = 500
  for (let skip = 0; ; skip += take) {
    const items = await inventory.listInventoryItems({}, { take, skip })
    for (const item of items) {
      if (item.sku !== resource.identifier && item.metadata?.isbn !== resource.identifier) continue
      await reconcileInventoryBookWorkflow(container).run({ input: { inventoryItemId: item.id } })
    }
    if (items.length < take) break
  }
}

// Receptor de avisos de Akeneo Connect entregados por n8n y del contrato histórico.
// Cada evento del lote se procesa y confirma de forma independiente (FR-012): un fallo en
// un evento no revierte ni bloquea la aplicación de los demás eventos del mismo lote.

// El flujo n8n y el emisor histórico usan autenticación propia de esta ruta.
// Medusa comprueba sus credenciales antes de que puedan procesar un evento.
export const AUTHENTICATE = false

async function applyEvent(
  container: MedusaRequest["scope"],
  event: AkeneoWebhookEvent
): Promise<AkeneoEventOutcome> {
  try {
    switch (event.event_type) {
      case "product.created":
      case "product.updated":
        await reconcileExistingInventoryBook(
          container,
          event.data.resource as unknown as AkeneoProductResource
        )
        return { event_id: event.event_id, status: "applied" }

      case "product.removed":
        await unpublishProduct(
          container,
          (event.data.resource as unknown as AkeneoProductResource).identifier
        )
        return { event_id: event.event_id, status: "applied" }

      case "category.created":
      case "category.updated":
        await syncCategory(container, event.data.resource as unknown as AkeneoCategoryResource)
        return { event_id: event.event_id, status: "applied" }

      case "category.removed":
        await unpublishCategory(
          container,
          (event.data.resource as unknown as AkeneoCategoryResource).code
        )
        return { event_id: event.event_id, status: "applied" }

      case "reference_entity_record.created":
      case "reference_entity_record.updated":
      case "reference_entity_record.removed":
        // Autores y editoriales son autoridad exclusiva de Directus.
        return { event_id: event.event_id, status: "applied" }

      default:
        return {
          event_id: event.event_id,
          status: "failed",
          reason: `Unsupported event_type: ${event.event_type}`,
        }
    }
  } catch (error) {
    if (error instanceof DependencyTimeoutError) {
      return { event_id: event.event_id, status: "retrying" }
    }
    return {
      event_id: event.event_id,
      status: "failed",
      reason: error instanceof Error ? error.message : "Unknown error",
    }
  }
}

const EVENT_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const ISBN_13 = /^97[89]\d{10}$/

function record(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined
  return value as Record<string, unknown>
}

function readNativeProductUpdates(body: Buffer) {
  const payload = record(JSON.parse(body.toString("utf8")))
  const events = payload?.events
  if (!Array.isArray(events) || !events.length || events.length > 10) return null

  const updates: Array<{ eventId: string; isbn: string }> = []
  for (const entry of events) {
    const event = record(entry)
    if (!event || typeof event.action !== "string") return null
    if (event.action !== "product.created" && event.action !== "product.updated") continue

    const eventId = event.event_id
    const identifier = record(record(event.data)?.resource)?.identifier
    if (typeof eventId !== "string" || !EVENT_ID.test(eventId) ||
        (identifier !== null && typeof identifier !== "string")) {
      return null
    }
    if (identifier === null || !ISBN_13.test(identifier) || !isValidIsbn13(identifier)) continue
    updates.push({ eventId: eventId.toLowerCase(), isbn: identifier })
  }
  return updates
}

async function receiveNativeWebhook(req: MedusaRequest, res: MedusaResponse) {
  const body = Buffer.from(req.rawBody ?? "")
  if (!body.length && (Number(req.headers["content-length"]) > 0 ||
      (req.rawBody == null && req.headers["transfer-encoding"] !== undefined))) {
    res.status(422).json({ message: "Invalid Akeneo event batch" })
    return
  }

  // n8n forwards Akeneo's authenticated connectivity test with an empty body.
  if (!body.length) {
    res.status(200).json({ ok: true })
    return
  }

  let updates
  try {
    updates = readNativeProductUpdates(body)
  } catch {
    updates = null
  }
  if (!updates) {
    res.status(422).json({ message: "Invalid Akeneo event batch" })
    return
  }
  if (!updates.length) {
    res.status(200).json({ accepted: 0, duplicates: 0 })
    return
  }

  let receipt
  try {
    receipt = await enqueueAkeneoProductUpdates(req.scope, updates)
  } catch {
    const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
    logger.error("[akeneo-sync] Could not persist the native product update batch.")
    res.status(503).json({ message: "Akeneo event storage is unavailable" })
    return
  }
  res.status(202).json(receipt)
  if (receipt.accepted) void signalAkeneoProductUpdates(req.scope)
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const authorization = req.headers.authorization
  const legacySignature = req.headers["x-akeneo-webhook-signature"]
  if (req.headers["x-akeneo-request-signature"] !== undefined ||
      req.headers["x-akeneo-request-timestamp"] !== undefined ||
      (authorization !== undefined && legacySignature !== undefined)) {
    res.status(401).json({ message: "Unauthorized webhook" })
    return
  }
  if (legacySignature === undefined) {
    if (!verifyAkeneoMedusaIngestToken(authorization)) {
      res.status(401).json({ message: "Unauthorized webhook" })
      return
    }
    await receiveNativeWebhook(req, res)
    return
  }

  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  const rawBody = JSON.stringify(req.body) ?? ""
  if (typeof legacySignature !== "string" || !verifyAkeneoWebhookSignature(rawBody, legacySignature)) {
    logger.warn("[akeneo-sync] Rejected webhook with invalid signature.")
    res.status(401).json({ message: "Invalid signature" })
    return
  }

  const payload = req.body as AkeneoWebhookPayload
  if (!payload?.events || !Array.isArray(payload.events) || payload.events.length === 0) {
    res.status(422).json({ message: "Missing or empty 'events' array" })
    return
  }

  // FR-012: cada evento se procesa de forma independiente, sin rollback conjunto del lote.
  // Se conserva el orden del lote. Los productos se reconcilian únicamente si
  // ya existe su SKU en inventario; autores y editoriales se leen de Directus.
  const outcomes: AkeneoEventOutcome[] = []
  for (const event of payload.events) {
    outcomes.push(await applyEvent(req.scope, event))
  }

  const hasFailed = outcomes.some((o) => o.status === "failed")
  const hasRetrying = outcomes.some((o) => o.status === "retrying")
  const allApplied = outcomes.every((o) => o.status === "applied")

  for (const outcome of outcomes) {
    if (outcome.status === "failed") {
      logger.error(
        `[akeneo-sync] Event ${outcome.event_id} failed: ${outcome.reason}`
      )
    }
  }

  if (allApplied) {
    res.status(200).json({ outcomes })
    return
  }

  if (hasFailed && !hasRetrying) {
    res.status(422).json({ outcomes })
    return
  }

  if (hasFailed || hasRetrying) {
    // Resultado mixto dentro del lote (FR-012) o reintentos pendientes (FR-011).
    res.status(207).json({ outcomes })
    return
  }

  res.status(202).json({ outcomes })
}
