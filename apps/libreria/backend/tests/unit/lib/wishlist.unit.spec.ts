import type { MedusaContainer } from "@medusajs/framework/types"
import { addWishlistItem, countInterest, getOrCreateWishlist, interestCountKey, interestCountVersionKey, isWishlistItemType, productIdParam, publicBookOrigins, publicInterestCounts, removeWishlistItem, requestChannel, setInterestNotify } from "../../../src/lib/wishlist"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { WISHLIST_MODULE } from "../../../src/modules/wishlist"

const saved = { ...process.env }
afterEach(() => { process.env = { ...saved } })
const imported = { id: "p", status: "published", metadata: { isbn: "978", erpnext_supply_origin: "import" }, sales_channels: [{ id: "channel" }] }
const localVariant = { sku: "literaria-local-978", product_id: "p", manage_inventory: true, allow_backorder: false,
  prices: [{ currency_code: "cop", amount: 40000 }], inventory_items: [{ inventory: { id: "ii" } }] }
const localItem = { id: "ii", sku: "literaria-local-978", metadata: { supply_type: "local", isbn: "978", erpnext_local_approval: "LOCAL-1" } }

function setup(product: unknown = imported, local = false) {
  const service = {
    listWishlists: jest.fn().mockResolvedValue([{ id: "w" }]), createWishlists: jest.fn(),
    listWishlistItems: jest.fn().mockResolvedValue([]), createWishlistItems: jest.fn().mockResolvedValue({ id: "item" }),
    updateWishlistItems: jest.fn().mockImplementation(async data => ({ ...data, updated: true })), softDeleteWishlistItems: jest.fn(),
    listBookImportStages: jest.fn().mockResolvedValue([]),
  }
  const graph = jest.fn(async ({ entity }: { entity: string }) => ({
    data: entity === "product" ? (product ? [product] : []) : local ? [localVariant] : [],
  }))
  const inventory = {
    listInventoryItems: jest.fn().mockResolvedValue(local ? [localItem] : []),
    listInventoryLevels: jest.fn().mockResolvedValue([{ inventory_item_id: "ii", stocked_quantity: 2, reserved_quantity: 0 }]),
  }
  const cache = { get: jest.fn().mockResolvedValue(null), set: jest.fn(), invalidate: jest.fn() }
  const services: Record<string, unknown> = { [ContainerRegistrationKeys.QUERY]: { graph }, [WISHLIST_MODULE]: service,
    [Modules.INVENTORY]: inventory, [Modules.CACHE]: cache }
  const scope = { resolve: (key: string) => services[key] } as unknown as MedusaContainer
  return { scope, service, cache, services }
}
const input = (type: "saved" | "interest", notify?: boolean) => ({ customerId: "customer", channelId: "channel", productId: "p", type, notify })

describe("wishlist catalogue and interest rules", () => {
  it("validates channel and product boundaries", () => {
    expect(requestChannel({ publishable_key_context: { sales_channel_ids: ["channel"] } })).toBe("channel")
    expect(() => requestChannel({})).toThrow("canal")
    expect(productIdParam(" product ")).toBe(" product ")
    for (const value of [null, "", "x".repeat(256)]) expect(() => productIdParam(value)).toThrow("libro")
  })
  it("creates a missing list and fails closed when a creation race is not recoverable", async () => {
    const { service } = setup()
    service.listWishlists.mockResolvedValueOnce([])
    service.createWishlists.mockResolvedValue({ id: "new" })
    expect(await getOrCreateWishlist(service as never, "customer", "channel")).toEqual({ id: "new" })
    service.listWishlists.mockReset().mockResolvedValue([])
    service.createWishlists.mockRejectedValue(new Error("database"))
    await expect(getOrCreateWishlist(service as never, "customer", "channel")).rejects.toThrow("database")
  })
  it("accepts only the two persisted wishlist item types", () => {
    expect(["saved", "interest"].every(isWishlistItemType)).toBe(true)
    expect(["", "Saved", "import", null, 1].some(isWishlistItemType)).toBe(false)
  })
  it.each([null, { ...imported, status: "draft" }, { ...imported, sales_channels: [{ id: "other" }] }])("rejects books outside this store's catalogue", async product => {
    const { scope, service } = setup(product)
    await expect(addWishlistItem(scope, input("saved"))).rejects.toThrow("catálogo")
    expect(service.createWishlistItems).not.toHaveBeenCalled()
  })
  it("looks up the authenticated customer's list in the correct channel", async () => {
    const { scope, service } = setup()
    await addWishlistItem(scope, input("saved"))
    expect(service.listWishlists).toHaveBeenCalledWith({ customer_id: "customer", sales_channel_id: "channel" })
    expect(service.createWishlistItems).toHaveBeenCalledWith({ wishlist_id: "w", product_id: "p", type: "saved", notify: true })
  })
  it("keeps saved and interest apart and does not count the same item twice", async () => {
    const { scope, service, cache } = setup()
    await addWishlistItem(scope, input("interest"))
    expect(service.listWishlistItems).toHaveBeenLastCalledWith({ wishlist_id: "w", product_id: "p", type: "interest" })
    expect(cache.invalidate).toHaveBeenCalledWith(interestCountKey("channel", "p"))
    service.listWishlistItems.mockResolvedValue([{ id: "existing", notify: true }])
    cache.invalidate.mockClear()
    expect(await addWishlistItem(scope, input("interest"))).toEqual({ id: "existing", notify: true })
    expect(service.createWishlistItems).toHaveBeenCalledTimes(1)
    expect(cache.invalidate).not.toHaveBeenCalled()
  })
  it("rejects interest in local, national and Segundazo books but still lets them be saved", async () => {
    const local = setup(imported, true)
    await expect(addWishlistItem(local.scope, input("interest"))).rejects.toThrow("importación")
    const national = setup({ ...imported, metadata: { isbn: "978", erpnext_supply_origin: "national" } })
    await expect(addWishlistItem(national.scope, input("interest"))).rejects.toThrow("importación")
    process.env.SEGUNDAZO_SALES_CHANNEL_ID = "channel"
    const segundazo = setup()
    await expect(addWishlistItem(segundazo.scope, input("interest"))).rejects.toThrow("importación")
    for (const { scope, service } of [local, national, segundazo]) {
      expect(service.createWishlistItems).not.toHaveBeenCalled()
      await addWishlistItem(scope, input("saved"))
      expect(service.createWishlistItems).toHaveBeenCalledTimes(1)
    }
  })
  it("rejects interest once the book has arrived", async () => {
    const { scope, service } = setup()
    service.listBookImportStages.mockResolvedValue([{ product_id: "p", stage: "local" }])
    await expect(addWishlistItem(scope, input("interest"))).rejects.toThrow("importación")
  })
  it("updates the e-mail notice of an existing interest and re-arms it", async () => {
    const { scope, service } = setup()
    service.listWishlistItems.mockResolvedValue([{ id: "existing", notify: false }])
    expect(await addWishlistItem(scope, input("interest", true))).toEqual({ id: "existing", notify: true, notified_at: null, updated: true })
    service.listWishlistItems.mockResolvedValue([{ id: "existing", notify: true }])
    await setInterestNotify(scope, { customerId: "customer", channelId: "channel", productId: "p", notify: false })
    expect(service.updateWishlistItems).toHaveBeenLastCalledWith({ id: "existing", notify: false })
    expect(await setInterestNotify(scope, { customerId: "customer", channelId: "channel", productId: "p", notify: true })).toEqual({ id: "existing", notify: true })
  })
  it("refuses a notice change for a book without interest", async () => {
    const { scope } = setup()
    await expect(setInterestNotify(scope, { customerId: "customer", channelId: "channel", productId: "p", notify: true })).rejects.toThrow("interés")
  })
  it("removes idempotently", async () => {
    const { scope, service, cache } = setup()
    service.listWishlistItems.mockResolvedValueOnce([{ id: "a" }]).mockResolvedValueOnce([])
    const removal = { customerId: "customer", channelId: "channel", productId: "p", type: "interest" as const }
    expect(await removeWishlistItem(scope, removal)).toEqual({ product_id: "p", type: "interest", deleted: true })
    expect(await removeWishlistItem(scope, removal)).toEqual({ product_id: "p", type: "interest", deleted: true })
    expect(service.softDeleteWishlistItems).toHaveBeenCalledTimes(1)
    expect(service.softDeleteWishlistItems).toHaveBeenCalledWith(["a"])
    expect(cache.invalidate).toHaveBeenCalledTimes(1)
    service.listWishlistItems.mockResolvedValue([{ id: "saved" }])
    await removeWishlistItem(scope, { ...removal, type: "saved" })
    expect(cache.invalidate).toHaveBeenCalledTimes(1)
    service.listWishlists.mockResolvedValue([])
    await removeWishlistItem(scope, removal)
  })
  it("recovers from concurrent list and item creation", async () => {
    const { scope, service } = setup()
    service.listWishlists.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "w" }])
    service.createWishlists.mockRejectedValue(new Error("unique list"))
    service.listWishlistItems.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "concurrent" }])
    service.createWishlistItems.mockRejectedValue(new Error("unique item"))
    expect(await addWishlistItem(scope, input("saved"))).toEqual({ id: "concurrent" })
  })
  it("propagates a database failure with no saved item", async () => {
    const { scope, service } = setup()
    service.createWishlistItems.mockRejectedValue(new Error("database unavailable"))
    await expect(addWishlistItem(scope, input("saved"))).rejects.toThrow("database unavailable")
  })
})

describe("interest counts", () => {
  it("returns immediately when every requested count is cached", async () => {
    const { scope, cache } = setup()
    cache.get.mockResolvedValue(4)
    expect(await countInterest(scope, "channel", ["a", "a"])).toEqual({ a: 4 })
  })
  it("counts imported public books and ignores draft or foreign products", async () => {
    const { scope, services } = setup()
    const builder: object = new Proxy({}, { get: (_t, name) => name === "then"
      ? (resolve: (rows: unknown[]) => void) => resolve([{ product_id: "p", count: 2 }]) : () => builder })
    services[ContainerRegistrationKeys.PG_CONNECTION] = () => builder
    expect(await publicInterestCounts(scope, "channel", ["p"])).toEqual({ p: 2 })
  })
  it("publishes counts and origins only for books visible in this channel", async () => {
    const national = { ...imported, metadata: { isbn: "978", erpnext_supply_origin: "national" } }
    const { scope } = setup(national)
    expect(await publicInterestCounts(scope, "channel", ["p", "p"])).toEqual({ p: 0 })
    expect(await publicBookOrigins(scope, "channel", ["p", "p"])).toEqual({
      p: expect.objectContaining({ origin: null, interest: false }),
    })
    expect(await publicInterestCounts(scope, "channel", [])).toEqual({})
    expect(await publicBookOrigins(scope, "channel", [])).toEqual({})
  })
  it("counts distinct readers in one grouped query and caches each book", async () => {
    const { scope, cache, services } = setup()
    cache.get.mockImplementation(async (key: string) => key === interestCountKey("channel", "cached") ? 7 : null)
    const calls: unknown[][] = []
    const builder: object = new Proxy({}, { get: (_target, name) => name === "then"
      ? (resolve: (rows: unknown) => void) => resolve([{ product_id: "a", count: "2" }])
      : (...args: unknown[]) => { calls.push([name, ...args]); return builder } })
    services[ContainerRegistrationKeys.PG_CONNECTION] = () => builder
    expect(await countInterest(scope, "channel", ["a", "b", "cached", "a"])).toEqual({ a: 2, b: 0, cached: 7 })
    expect(calls).toContainEqual(["whereIn", "i.product_id", ["a", "b"]])
    expect(calls).toContainEqual(["where", "w.sales_channel_id", "channel"])
    expect(cache.set).toHaveBeenCalledWith(interestCountKey("channel", "a"), 2, 300)
    expect(cache.set).toHaveBeenCalledWith(interestCountKey("channel", "b"), 0, 300)
  })
  it("does not cache a count when a write lands while counting", async () => {
    const { scope, cache, services } = setup()
    let version: string | null = null
    cache.get.mockImplementation(async (key: string) => key === interestCountVersionKey("channel", "a") ? version : null)
    const builder: object = new Proxy({}, { get: (_target, name) => name === "then"
      ? (resolve: (rows: unknown) => void) => { version = "bumped"; resolve([{ product_id: "a", count: "1" }]) }
      : () => builder })
    services[ContainerRegistrationKeys.PG_CONNECTION] = () => builder
    expect(await countInterest(scope, "channel", ["a"])).toEqual({ a: 1 })
    expect(cache.set).not.toHaveBeenCalled()
  })
})
