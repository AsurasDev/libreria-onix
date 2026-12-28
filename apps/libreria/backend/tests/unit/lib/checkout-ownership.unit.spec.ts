import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { requireOwnedCart } from "../../../src/api/middlewares"

function request(owner: string, path = "/store/carts/cart_1/complete", body = {}, channel?: string) {
  const graph = jest.fn(async ({ entity }) => ({ data: entity === "customer"
    ? [{ id: "cus_1", has_account: true }]
    : entity === "payment_collection" ? [{ id: "paycol_1", cart: { id: "cart_1" } }] : [{ id: "cart_1", customer_id: owner, sales_channel_id: channel }] }))
  return { req: { auth_context: { actor_id: "cus_1" }, path, body,
    params: { id: path.endsWith("payment-sessions") ? "paycol_1" : "cart_1" },
    scope: { resolve: () => ({ graph }) } } as unknown as AuthenticatedMedusaRequest, graph }
}

describe("checkout cart ownership", () => {
  it("allows the registered owner to continue", async () => {
    const { req } = request("cus_1"); const next = jest.fn()
    await requireOwnedCart(req, {} as MedusaResponse, next)
    expect(next).toHaveBeenCalledTimes(1)
  })
  it.each(["/store/carts/cart_1/complete", "/store/payment-collections/paycol_1/payment-sessions"])("rejects another customer's cart at %s", async (path) => {
    const { req } = request("cus_other", path)
    await expect(requireOwnedCart(req, {} as MedusaResponse, jest.fn())).rejects.toThrow("asociada a tu cuenta")
  })
  it("checks the cart linked to a payment collection", async () => {
    const { req, graph } = request("cus_1", "/store/payment-collections/paycol_1/payment-sessions")
    await requireOwnedCart(req, {} as MedusaResponse, jest.fn())
    expect(graph).toHaveBeenCalledWith({ entity: "payment_collection", fields: ["id", "cart.id"], filters: { id: "paycol_1" } })
    expect(graph).toHaveBeenLastCalledWith(expect.objectContaining({ entity: "cart", filters: { id: "cart_1" } }))
  })
  it("rejects a payment collection without a linked cart", async () => {
    const { req, graph } = request("cus_1", "/store/payment-collections/missing/payment-sessions")
    graph.mockImplementation(async ({ entity }) => ({ data: entity === "customer" ? [{ id: "cus_1", has_account: true }] : [] }))
    await expect(requireOwnedCart(req, {} as MedusaResponse, jest.fn())).rejects.toThrow("asociada a tu cuenta")
  })
  it("checks the requested cart when creating a payment collection", async () => {
    const { req, graph } = request("cus_1", "/store/payment-collections", { cart_id: "cart_2" })
    req.params = {}
    await requireOwnedCart(req, {} as MedusaResponse, jest.fn())
    expect(graph).toHaveBeenLastCalledWith(expect.objectContaining({ filters: { id: "cart_2" } }))
  })
})

describe("shared checkout during store cutover", () => {
  const original = process.env.CLOSED_CHECKOUT_SALES_CHANNEL_IDS
  beforeEach(() => {
    process.env.CLOSED_CHECKOUT_SALES_CHANNEL_IDS = "sc_10, sc_2"
  })
  afterEach(() => {
    if (original === undefined) delete process.env.CLOSED_CHECKOUT_SALES_CHANNEL_IDS
    else process.env.CLOSED_CHECKOUT_SALES_CHANNEL_IDS = original
  })

  it.each([
    "/store/carts/cart_1/complete",
    "/store/payment-collections",
    "/store/payment-collections/paycol_1/payment-sessions",
  ])("blocks existing carts on the stored channel at %s", async path => {
    const { req } = request("cus_1", path, { cart_id: "cart_1", sales_channel_id: "sc_1" }, "sc_2")
    if (path === "/store/payment-collections") req.params = {}
    const next = jest.fn()
    await expect(requireOwnedCart(req, {} as MedusaResponse, next)).rejects.toThrow("compras están pausadas")
    expect(next).not.toHaveBeenCalled()
  })

  it("keeps other channels open even with similar IDs", async () => {
    const { req } = request("cus_1", undefined, {}, "sc_1")
    const next = jest.fn()
    await requireOwnedCart(req, {} as MedusaResponse, next)
    expect(next).toHaveBeenCalledTimes(1)
  })

  it("keeps the ownership check ahead of the cutover check", async () => {
    const { req } = request("cus_other", undefined, {}, "sc_10")
    await expect(requireOwnedCart(req, {} as MedusaResponse, jest.fn())).rejects.toThrow("asociada a tu cuenta")
  })

  it("pauses carts without a known channel during cutover", async () => {
    const { req } = request("cus_1")
    await expect(requireOwnedCart(req, {} as MedusaResponse, jest.fn())).rejects.toThrow("compras están pausadas")
  })

  it.each(["sc_2,", "sc_2;sc_1", " "])("fails closed for malformed configuration %j", async value => {
    process.env.CLOSED_CHECKOUT_SALES_CHANNEL_IDS = value
    const { req } = request("cus_1", undefined, {}, "sc_1")
    await expect(requireOwnedCart(req, {} as MedusaResponse, jest.fn())).rejects.toThrow("compras están pausadas")
  })
})
