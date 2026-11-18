import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { requireOwnedCart } from "../../../src/api/middlewares"
import { GET as activeCart } from "../../../src/api/store/customers/me/active-cart/route"

const request = (channel: string) => ({ auth_context: { actor_id: "cus_1" }, path: "/store/carts/cart_1/complete", body: {},
  publishable_key_context: { sales_channel_ids: ["sc_segundazo"] }, params: { id: "cart_1" },
  scope: { resolve: () => ({ graph: async ({ entity }: { entity: string }) => ({ data: entity === "customer"
    ? [{ id: "cus_1", has_account: true }] : [{ id: "cart_1", customer_id: "cus_1", sales_channel_id: channel }] }) }) },
})
it("rejects checkout of a customer's Literaria cart through the Segundazo key", async () => {
  await expect(requireOwnedCart(request("sc_literaria") as unknown as AuthenticatedMedusaRequest, {} as MedusaResponse, jest.fn())).rejects.toThrow()
  const next = jest.fn()
  await requireOwnedCart(request("sc_segundazo") as unknown as AuthenticatedMedusaRequest, {} as MedusaResponse, next)
  expect(next).toHaveBeenCalledTimes(1)
})
it("recovers saved carts only within the current storefront channel", async () => {
  const graph = jest.fn().mockResolvedValue({ data: [] })
  const req = request("sc_segundazo")
  req.scope.resolve = () => ({ graph })
  const res = { setHeader: jest.fn(), json: jest.fn() }
  await activeCart(req as unknown as AuthenticatedMedusaRequest, res as unknown as MedusaResponse)
  expect(graph).toHaveBeenCalledWith(expect.objectContaining({ filters: {
    customer_id: "cus_1", completed_at: null, sales_channel_id: ["sc_segundazo"],
  } }))
  expect(res.json).toHaveBeenCalledWith({ cart_id: null })
})
