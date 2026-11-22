import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { requireOwnedCart } from "../../../src/api/middlewares"

function request(owner: string, path = "/store/carts/cart_1/complete", body = {}) {
  const graph = jest.fn(async ({ entity }) => ({ data: entity === "customer"
    ? [{ id: "cus_1", has_account: true }]
    : entity === "payment_collection" ? [{ id: "paycol_1", cart: { id: "cart_1" } }] : [{ id: "cart_1", customer_id: owner }] }))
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
