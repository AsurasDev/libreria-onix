import { randomUUID } from "node:crypto"
import type { MedusaContainer } from "@medusajs/framework"
import type { IEventBusModuleService, ILockingModule } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows"
import { acceptsBookstore } from "../../lib/bookstore"
import { isValidIsbn13 } from "../inventory-book/isbn"
import { filosoficaCollectionSlug } from "../inventory-book/philosophy-collections"
import { inventoryBookIdentity, SEGUNDAZO, type InventoryBook } from "../inventory-book/secondhand"
import { interruptedCatalogRead } from "../inventory-book/source-read-recovery"
import { fetchAkeneoBook } from "../inventory-book/sources"

export const AKENEO_PRODUCT_UPDATE_QUEUED = "akeneo.product-update.queued"
const TABLE = "public.akeneo_product_update_inbox"
const MAX_ATTEMPTS = 5
const LEASE_SECONDS = 600
const AKENEO_READ_TIMEOUT_MS = 20_000
const INVENTORY_LOCK_TIMEOUT_SECONDS = 180
const MAX_PER_DRAIN = 20
const activeDrains = new WeakMap<object, Promise<number>>()

export type AkeneoProductUpdate = { eventId: string; isbn: string }
type Claim = { event_id: string; isbn: string; attempts: number; lease_token: string }
type Outcome = "applied" | "unchanged" | "no_inventory" | "no_product" | "no_source" |
  "retryable_source_read" | "retryable_lock" | "reconcile_failed"
type ProductVariant = {
  sku?: string | null
  inventory_items?: Array<{ inventory?: { id: string } }>
  product?: { id: string; metadata?: Record<string, unknown> | null }
}

/** A unique event ID is recorded transactionally before acknowledging Akeneo. */
export async function enqueueAkeneoProductUpdates(container: MedusaContainer, updates: readonly AkeneoProductUpdate[]) {
  const events = new Map<string, string>()
  for (const { eventId, isbn } of updates) {
    if (!/^[a-z0-9-]{1,128}$/i.test(eventId) || !isValidIsbn13(isbn)) {
      throw new TypeError("Identificador de evento o ISBN inválido.")
    }
    const eventKey = eventId.toLowerCase()
    const previous = events.get(eventKey)
    if (previous && previous !== isbn) throw new TypeError("Un mismo evento tiene dos ISBN.")
    events.set(eventKey, isbn)
  }
  if (!events.size) return { accepted: 0, duplicates: 0 }

  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const rows = [...events].sort(([a], [b]) => a.localeCompare(b)).map(([event_id, isbn]) => ({ event_id, isbn }))
  return await db.transaction(async trx => {
    const inserted = await trx(TABLE).insert(rows).onConflict("event_id").ignore().returning("event_id")
    if (inserted.length !== rows.length) {
      const recorded: typeof rows = await trx(TABLE).whereIn("event_id", [...events.keys()]).select("event_id", "isbn")
      if (recorded.some(({ event_id, isbn }) => events.get(event_id) !== isbn)) {
        throw new TypeError("El identificador ya pertenece a otro ISBN.")
      }
    }
    return { accepted: inserted.length, duplicates: updates.length - inserted.length }
  })
}

/** The event only wakes the worker. The committed database entry is authoritative. */
export function signalAkeneoProductUpdates(container: MedusaContainer): void {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const unavailable = () => logger.warn("[akeneo-product-updates] No se pudo avisar al worker; el job programado sigue disponible.")
  try {
    const bus = container.resolve<IEventBusModuleService>(Modules.EVENT_BUS)
    void bus.emit({ name: AKENEO_PRODUCT_UPDATE_QUEUED, data: {} }).catch(unavailable)
  } catch {
    unavailable()
  }
}

function retryableAkeneoRead(error: unknown): boolean {
  // These statuses originate in the authoritative product read or its OAuth.
  // Do not extend this retry to timeouts or failures in a Medusa product write.
  return interruptedCatalogRead(error) || error instanceof Error &&
    /^Akeneo (?:OAuth|producto) respondió HTTP (?:429|5\d{2})\.$/.test(error.message)
}

async function reconcileUpdate(container: MedusaContainer, isbn: string): Promise<Outcome> {
  if (!isValidIsbn13(isbn)) return "reconcile_failed"
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const items: InventoryBook[] = await db<InventoryBook>("inventory_item")
    .select("id", "sku", "metadata")
    .whereNull("deleted_at")
    .andWhere(function () {
      this.whereIn("sku", [isbn, `filosofica-${isbn}`]).orWhere(function () {
        this.whereLike("sku", "segundazo-%")
          .andWhereRaw("metadata->>'bookstore_id' = ? AND metadata->>'book_condition' = ? AND metadata->>'isbn' = ?",
            [SEGUNDAZO, "used", isbn])
      })
    })
    .orderBy("id")

  const candidates = items.flatMap(item => {
    try {
      const identity = inventoryBookIdentity(item)
      const bookstore = identity.used ? SEGUNDAZO : identity.bookstoreId ?? "literaria"
      return identity.isbn === isbn && acceptsBookstore(bookstore)
        ? [{ id: item.id, sku: identity.sku, bookstore }]
        : []
    } catch {
      return []
    }
  })
  if (!candidates.length) return "no_inventory"

  const locking = container.resolve<ILockingModule>(Modules.LOCKING)
  let entered = false
  try {
    // Take the same inventory locks used by catalog reconciliation before
    // reading either source metadata or the current Medusa product.
    return await locking.execute(candidates.map(({ id }) => id), async (): Promise<Outcome> => {
      entered = true
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const { data: variants } = await query.graph({
        entity: "product_variant",
        filters: { sku: candidates.map(({ sku }) => sku) },
        fields: ["sku", "inventory_items.inventory.id", "product.id", "product.metadata"],
      }) as { data: ProductVariant[] }

      const targets = new Map<string, { metadata: Record<string, unknown>; bookstore: string }>()
      for (const { id, sku, bookstore } of candidates) {
        const linked = variants.filter(variant => {
          if (variant.sku !== sku || !variant.product) return false
          const metadata = variant.product.metadata ?? {}
          if (metadata.isbn && metadata.isbn !== isbn) return false
          if (metadata.inventory_item_id && metadata.inventory_item_id !== id) return false
          const links = variant.inventory_items?.flatMap(link => link.inventory ? [link.inventory.id] : []) ?? []
          return links.length ? links.includes(id) : metadata.inventory_item_id === id
        })
        if (linked.length > 1) return "reconcile_failed"
        const product = linked[0]?.product
        if (!product) continue
        if (targets.has(product.id)) return "reconcile_failed"
        targets.set(product.id, { metadata: product.metadata ?? {}, bookstore })
      }
      if (!targets.size) return "no_product"

      const deadline = AbortSignal.timeout(AKENEO_READ_TIMEOUT_MS)
      const fetchWithDeadline: typeof fetch = (input, init) => {
        const callerSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined)
        const signal = callerSignal ? AbortSignal.any([callerSignal, deadline]) : deadline
        return fetch(input, { ...init, signal })
      }
      let akeneo
      try {
        akeneo = await fetchAkeneoBook(isbn, fetchWithDeadline)
      } catch (error) {
        return deadline.aborted || retryableAkeneoRead(error) ? "retryable_source_read" : "reconcile_failed"
      }
      if (!akeneo || !akeneo.enabled) return "no_source"
      if (akeneo.isbn !== isbn) return "reconcile_failed"

      const subjects = [...new Set(akeneo.subjects)]
      const genre = akeneo.genre ?? null
      const updates: Array<{ id: string; metadata: Record<string, unknown> }> = []
      for (const [id, { metadata, bookstore }] of targets) {
        const collection = bookstore === "filosofica"
          ? filosoficaCollectionSlug(metadata.collection_slug, subjects)
          : akeneo.collectionSlug ?? null
        const sameSubjects = Array.isArray(metadata.subjects)
          ? JSON.stringify([...metadata.subjects].sort()) === JSON.stringify([...subjects].sort())
          : !subjects.length && metadata.subjects == null
        if (sameSubjects && (metadata.genre ?? null) === genre && (metadata.collection_slug ?? null) === collection) continue
        updates.push({ id, metadata: { ...metadata, subjects, genre, collection_slug: collection } })
      }
      if (!updates.length) return "unchanged"
      await updateProductsWorkflow(container).run({ input: { products: updates } })
      return "applied"
    }, { timeout: INVENTORY_LOCK_TIMEOUT_SECONDS })
  } catch {
    return entered ? "reconcile_failed" : "retryable_lock"
  }
}

async function drain(container: MedusaContainer): Promise<number> {
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const expired = await db(TABLE).where({ status: "running" })
    .where("lease_expires_at", "<=", db.fn.now()).where("attempts", ">=", MAX_ATTEMPTS)
    .update({ status: "failed", last_outcome: "lease_attempts_exhausted", lease_token: null,
      lease_expires_at: null, updated_at: db.fn.now() })
  if (expired) logger.warn(JSON.stringify({ event: "akeneo_product_update_lease_exhausted", count: expired }))

  let processed = 0
  while (processed < MAX_PER_DRAIN) {
    const token = randomUUID()
    // Claim, lease and increment in the same transaction. The advisory lock
    // guards claims only; it is released before source calls or Medusa writes.
    const { rows: [claim] } = await db.raw<{ rows: Claim[] }>(`
      WITH claim_guard AS (
        SELECT pg_try_advisory_xact_lock(hashtext('medusa'), hashtext('akeneo-product-update-inbox')) AS allowed
      ), candidate AS (
        SELECT inbox.event_id FROM ${TABLE} AS inbox CROSS JOIN claim_guard
        WHERE claim_guard.allowed AND inbox.attempts < ? AND (
          (inbox.status = 'pending' AND inbox.next_attempt_at <= now()) OR
          (inbox.status = 'running' AND inbox.lease_expires_at <= now())
        )
        ORDER BY coalesce(inbox.lease_expires_at, inbox.next_attempt_at), inbox.event_id
        LIMIT 1 FOR UPDATE OF inbox SKIP LOCKED
      )
      UPDATE ${TABLE} AS inbox
      SET status = 'running', lease_token = ?, lease_expires_at = now() + (? * interval '1 second'),
          attempts = inbox.attempts + 1, updated_at = now()
      FROM candidate WHERE inbox.event_id = candidate.event_id
      RETURNING inbox.event_id, inbox.isbn, inbox.attempts, inbox.lease_token
    `, [MAX_ATTEMPTS, token, LEASE_SECONDS])
    if (!claim) break

    const outcome = await reconcileUpdate(container, claim.isbn)
    const retryable = outcome === "retryable_source_read" || outcome === "retryable_lock"
    const retry = retryable && claim.attempts < MAX_ATTEMPTS
    let status: string = outcome
    if (retry) status = "pending"
    else if (retryable || outcome === "reconcile_failed") status = "failed"
    else if (outcome === "no_source") status = "not_ready"
    const saved = await db(TABLE).where({ event_id: claim.event_id, lease_token: claim.lease_token, status: "running" })
      .update({
        status,
        last_outcome: outcome,
        lease_token: null,
        lease_expires_at: null,
        updated_at: db.fn.now(),
        ...(retry ? { next_attempt_at: db.raw("now() + (? * interval '1 second')", [30 * 2 ** (claim.attempts - 1)]) } : {}),
      })
    const evidence = JSON.stringify({ event: "akeneo_product_update", event_id: claim.event_id, isbn: claim.isbn,
      attempt: claim.attempts, status: saved ? status : "lease_lost", outcome })
    if (!saved || status === "failed") logger.warn(evidence)
    else logger.info(evidence)
    processed += 1
  }
  return processed
}

export async function drainAkeneoProductUpdates(container: MedusaContainer): Promise<number> {
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const current = activeDrains.get(db)
  if (current) return await current
  const running = drain(container)
  activeDrains.set(db, running)
  let processed: number
  try {
    processed = await running
  } finally {
    activeDrains.delete(db)
  }
  if (processed === MAX_PER_DRAIN) signalAkeneoProductUpdates(container)
  return processed
}
