import type { MedusaContainer } from "@medusajs/framework/types"
import handler, { arrivalKey, config, notifyImportArrived } from "../../../src/subscribers/import-stage-arrived"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { WISHLIST_MODULE } from "../../../src/modules/wishlist"

const saved = { ...process.env }
afterEach(() => { process.env = { ...saved } })
type Row = { id: string; wishlist_id: string; customer_id: string; sales_channel_id: string; notify: boolean; notified_at: Date | null; type: string; updated_at: Date }

type FakeBuilder = {
  join: () => FakeBuilder
  whereNull: () => FakeBuilder
  select: () => FakeBuilder
  where: (column: string, value: unknown) => FakeBuilder
  update: (values: { notified_at: unknown }) => Promise<number>
  then: (resolve: (value: unknown) => void) => void
}

/** A tiny stand-in for the two knex statements the subscriber runs against wishlist_item. */
function fakeDb(rows: Row[]) {
  const db = (table: string) => {
    let id: string | undefined
    const builder: FakeBuilder = {
      join: () => builder, whereNull: () => builder, select: () => builder,
      where: (column: string, value: unknown) => { if (column === "id") id = value as string; return builder },
      update: async (_values: { notified_at: unknown }) => {
        const row = rows.find(r => r.id === id && r.notified_at === null)
        if (row) row.notified_at = new Date()
        return row ? 1 : 0
      },
      then: (resolve: (value: unknown) => void) => resolve(table.startsWith("wishlist_item as")
        ? rows.filter(r => r.type === "interest" && r.notify && r.notified_at === null) : []),
    }
    return builder
  }
  db.fn = { now: () => "now()" }
  return db
}

function setup(rows: Row[], customers = [{ id: "c1", email: "ana@example.com", first_name: "Ana" }, { id: "c2", email: "beto@example.com", first_name: null }]) {
  const sentLog: Array<{ idempotency_key: string; status: string }> = []
  const createNotifications = jest.fn(async ({ idempotency_key }: { idempotency_key: string }) => {
    sentLog.push({ idempotency_key, status: "success" })
    return { id: `noti-${sentLog.length}`, status: "success" }
  })
  const listNotifications = jest.fn(async () => sentLog.map(n => ({ ...n })))
  const warn = jest.fn(), error = jest.fn()
  const stage = { current: "local" as string | null }
  const service = {
    listWishlistItems: jest.fn().mockResolvedValue([]), createWishlistItems: jest.fn().mockResolvedValue({ id: "saved" }),
    listBookImportStages: jest.fn(async () => stage.current ? [{ product_id: "p", stage: stage.current }] : []),
  }
  const graph = jest.fn(async ({ entity }: { entity: string }) => ({
    data: entity === "product" ? [{ id: "p", title: "Rayuela", handle: "rayuela" }] : customers,
  }))
  const services: Record<string, unknown> = {
    [ContainerRegistrationKeys.LOGGER]: { warn, error }, [ContainerRegistrationKeys.PG_CONNECTION]: fakeDb(rows),
    [ContainerRegistrationKeys.QUERY]: { graph }, [Modules.NOTIFICATION]: { createNotifications, listNotifications }, [WISHLIST_MODULE]: service,
  }
  return { container: { resolve: (key: string) => services[key] } as unknown as MedusaContainer, createNotifications, sentLog, stage, warn, error, service }
}
const row = (id: string, customer: string, notify = true): Row =>
  ({ id, wishlist_id: `w-${customer}`, customer_id: customer, sales_channel_id: "filosofica", notify, notified_at: null, type: "interest", updated_at: new Date(1000) })
type HandlerArgs = Parameters<typeof handler>[0]
const key = (id: string, armedAt = 1000) => `import-arrived:${id}:${armedAt}`

describe("import arrival e-mail", () => {
  it("listens to stage changes", () => {
    expect(config.event).toBe("wishlist.import_stage.changed")
  })
  it("sends only to readers who asked to be told, and saves the book for them", async () => {
    process.env.FILOSOFICA_SALES_CHANNEL_ID = "filosofica"
    process.env.FILOSOFICA_STOREFRONT_URL = "https://filosofica.example/inicio"
    const rows = [row("i1", "c1"), row("i2", "c2", false)]
    const { container, createNotifications, service } = setup(rows)
    expect(await notifyImportArrived(container, "p")).toEqual({ sent: 1, skipped: 0, failed: 0 })
    expect(createNotifications).toHaveBeenCalledTimes(1)
    expect(createNotifications).toHaveBeenCalledWith(expect.objectContaining({
      to: "ana@example.com", channel: "email", template: "import-arrived", idempotency_key: key("i1"),
      data: expect.objectContaining({ book_title: "Rayuela", book_url: "https://filosofica.example/producto/rayuela", store_name: "Filosófica" }),
    }))
    expect(rows[0].notified_at).toBeInstanceOf(Date)
    expect(rows[1].notified_at).toBeNull()
    expect(service.createWishlistItems).toHaveBeenCalledWith({ wishlist_id: "w-c1", product_id: "p", type: "saved", notify: true })
  })
  it("sends once, also across local → camino → local", async () => {
    const rows = [row("i1", "c1")]
    const { container, createNotifications } = setup(rows)
    for (const stage of ["local", "camino", "local"]) {
      await handler({ event: { name: config.event as string, data: { product_id: "p", stage } }, container } as unknown as HandlerArgs)
    }
    expect(createNotifications).toHaveBeenCalledTimes(1)
  })
  it("skips readers without an e-mail and leaves them pending", async () => {
    const rows = [row("i1", "c1"), row("i3", "c3")]
    const { container, createNotifications, warn } = setup(rows)
    expect(await notifyImportArrived(container, "p")).toEqual({ sent: 1, skipped: 1, failed: 0 })
    expect(createNotifications).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("c3"))
    expect(rows[1].notified_at).toBeNull()
  })
  it("keeps a reader whose e-mail failed pending and still tells the others", async () => {
    const rows = [row("i1", "c1"), row("i2", "c2")]
    const { container, createNotifications, error } = setup(rows)
    createNotifications.mockImplementationOnce(async () => { throw new Error("provider down") })
    expect(await notifyImportArrived(container, "p")).toEqual({ sent: 1, skipped: 0, failed: 1 })
    expect(error).toHaveBeenCalledWith(expect.stringContaining("provider down"))
    expect(rows[0].notified_at).toBeNull()
    expect(rows[1].notified_at).toBeInstanceOf(Date)
  })
  it("retries a failed send on a new key and records it", async () => {
    const rows = [row("i1", "c1")]
    const { container, createNotifications, sentLog } = setup(rows)
    createNotifications.mockImplementationOnce(async ({ idempotency_key }: { idempotency_key: string }) => {
      sentLog.push({ idempotency_key, status: "failure" })
      throw new Error("provider down")
    })
    expect(await notifyImportArrived(container, "p")).toEqual({ sent: 0, skipped: 0, failed: 1 })
    expect(await notifyImportArrived(container, "p")).toEqual({ sent: 1, skipped: 0, failed: 0 })
    expect(createNotifications.mock.calls.map(([n]) => n.idempotency_key)).toEqual([key("i1"), `${key("i1")}:retry-1`])
    expect(rows[0].notified_at).toBeInstanceOf(Date)
  })
  it("marks a reader already e-mailed for this arming without a second e-mail", async () => {
    const rows = [row("i1", "c1")]
    const { container, createNotifications, sentLog, service } = setup(rows)
    sentLog.push({ idempotency_key: key("i1"), status: "success" })
    expect(await notifyImportArrived(container, "p")).toEqual({ sent: 0, skipped: 0, failed: 0 })
    expect(createNotifications).not.toHaveBeenCalled()
    expect(rows[0].notified_at).toBeInstanceOf(Date)
    expect(service.createWishlistItems).toHaveBeenCalledWith(expect.objectContaining({ type: "saved" }))
  })
  it("e-mails again after the reader turns the notice back on", async () => {
    const rows = [row("i1", "c1")]
    const { container, createNotifications } = setup(rows)
    await notifyImportArrived(container, "p")
    // setInterestNotify(true) clears notified_at and updates the row.
    Object.assign(rows[0], { notified_at: null, updated_at: new Date(2000) })
    expect(await notifyImportArrived(container, "p")).toEqual({ sent: 1, skipped: 0, failed: 0 })
    expect(createNotifications.mock.calls.map(([n]) => n.idempotency_key)).toEqual([key("i1"), key("i1", 2000)])
  })
  it("does not count a send that created nothing and leaves the reader pending", async () => {
    const rows = [row("i1", "c1")]
    const { container, createNotifications } = setup(rows)
    createNotifications.mockImplementationOnce(async () => undefined as unknown as { id: string; status: string })
    expect(await notifyImportArrived(container, "p")).toEqual({ sent: 0, skipped: 1, failed: 0 })
    expect(rows[0].notified_at).toBeNull()
  })
  it("ignores a queued local event when the book is no longer local", async () => {
    const { container, createNotifications, stage } = setup([row("i1", "c1")])
    stage.current = "camino"
    await handler({ event: { name: config.event as string, data: { product_id: "p", stage: "local" } }, container } as unknown as HandlerArgs)
    expect(createNotifications).not.toHaveBeenCalled()
  })
  it("builds one key per arming and the next retry key after failures", () => {
    const item = { id: "i1", updated_at: new Date(1000) }
    expect(arrivalKey(item, [])).toEqual({ key: key("i1"), delivered: false })
    expect(arrivalKey(item, [{ idempotency_key: key("i1"), status: "failure" }, { idempotency_key: key("i9"), status: "success" }]))
      .toEqual({ key: `${key("i1")}:retry-1`, delivered: false })
    expect(arrivalKey(item, [{ idempotency_key: key("i1", 500), status: "success" }])).toEqual({ key: key("i1"), delivered: false })
  })
  it("ignores stages other than local", async () => {
    const { container, createNotifications } = setup([row("i1", "c1")])
    await handler({ event: { name: config.event as string, data: { product_id: "p", stage: "camino" } }, container } as unknown as HandlerArgs)
    expect(createNotifications).not.toHaveBeenCalled()
  })
})
