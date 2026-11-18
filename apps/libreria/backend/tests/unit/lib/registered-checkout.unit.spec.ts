import type { MedusaContainer } from "@medusajs/framework/types"
import { requireRegisteredCustomer } from "../../../src/lib/registered-checkout"

const scope = (customers: unknown[]) => ({ resolve: () => ({ graph: async () => ({ data: customers }) }) }) as unknown as MedusaContainer

describe("registered checkout", () => {
  it("rejects anonymous carts", async () => {
    await expect(requireRegisteredCustomer(scope([]))).rejects.toThrow("Inicia sesión")
  })
  it("rejects guest and deleted customer records", async () => {
    for (const customers of [[], [{ id: "guest", has_account: false }]]) {
      await expect(requireRegisteredCustomer(scope(customers), "guest")).rejects.toThrow("cuenta registrada")
    }
  })
  it("allows registered customers", async () => {
    await expect(requireRegisteredCustomer(scope([{ id: "customer", has_account: true }]), "customer")).resolves.toBeUndefined()
  })
})
