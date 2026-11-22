import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import middlewares, { requireWholeInitialItemQuantities, requireWholeLineItemQuantity } from "../../../src/api/middlewares"

describe("whole quantities in the initial items of a new cart", () => {
  const run = (body: unknown) => {
    const next = jest.fn()
    return { call: () => requireWholeInitialItemQuantities({ body } as unknown as AuthenticatedMedusaRequest, {} as MedusaResponse, next), next }
  }
  it.each([undefined, {}, { region_id: "reg_1" }, { items: [] }, { items: "x" }])("passes %p through", (body) => {
    const { call, next } = run(body)
    call()
    expect(next).toHaveBeenCalledTimes(1)
  })
  it("accepts whole positive quantities and items without quantity (Medusa validates those)", () => {
    const { call, next } = run({ items: [{ variant_id: "v1", quantity: 1 }, { variant_id: "v2", quantity: 99 }, { variant_id: "v3" }, null] })
    call()
    expect(next).toHaveBeenCalledTimes(1)
  })
  it.each([1.5, 0, -2, "1", null, NaN, Infinity, 2 ** 53, true])("rejects %p in any item", (quantity) => {
    const { call, next } = run({ items: [{ variant_id: "v1", quantity: 1 }, { variant_id: "v2", quantity }] })
    expect(call).toThrow(expect.objectContaining({ type: "invalid_data" }))
    expect(next).not.toHaveBeenCalled()
  })
  it("line-item routes use safe integers too", () => {
    const next = jest.fn()
    expect(() => requireWholeLineItemQuantity(1)({ body: { quantity: 2 ** 53 } } as unknown as AuthenticatedMedusaRequest, {} as MedusaResponse, next)).toThrow("número entero")
  })
  it("is registered on POST /store/carts without authentication, and zero remains valid for line updates", () => {
    const routes = (middlewares.routes ?? []) as Array<{ matcher: string; middlewares: unknown[] }>
    const create = routes.find((r) => r.matcher === "/store/carts")
    expect(create?.middlewares).toEqual([requireWholeInitialItemQuantities])
    const next = jest.fn()
    requireWholeLineItemQuantity(0)({ body: { quantity: 0 } } as unknown as AuthenticatedMedusaRequest, {} as MedusaResponse, next)
    expect(next).toHaveBeenCalledTimes(1)
  })
})

const run = (minimum: 0 | 1, body: unknown) => {
  const next = jest.fn()
  const call = () => requireWholeLineItemQuantity(minimum)({ body } as unknown as AuthenticatedMedusaRequest, {} as MedusaResponse, next)
  return { call, next }
}

describe("whole book quantities", () => {
  describe("creating a line item (minimum 1)", () => {
    it.each([1, 2, 10, 99])("accepts the integer %p", (quantity) => {
      const { call, next } = run(1, { variant_id: "variant_1", quantity })
      call()
      expect(next).toHaveBeenCalledTimes(1)
    })
    it.each([1.5, 0.5, 2.0000001, 0, -1, -1.5, "1", "1.5", null, NaN, Infinity, true, [1], {}])(
      "rejects %p with an invalid-data error (HTTP 400)",
      (quantity) => {
        const { call, next } = run(1, { variant_id: "variant_1", quantity })
        expect(call).toThrow(expect.objectContaining({ type: "invalid_data" }))
        expect(next).not.toHaveBeenCalled()
      }
    )
    it("leaves a missing quantity to Medusa's own validation", () => {
      const { call, next } = run(1, { variant_id: "variant_1" })
      call()
      expect(next).toHaveBeenCalledTimes(1)
    })
  })

  describe("updating a line item (minimum 0, where 0 removes the line)", () => {
    it.each([0, 1, 3])("accepts the integer %p", (quantity) => {
      const { call, next } = run(0, { quantity })
      call()
      expect(next).toHaveBeenCalledTimes(1)
    })
    it.each([1.5, 0.1, -1, "2", null])("rejects %p", (quantity) => {
      const { call, next } = run(0, { quantity })
      expect(call).toThrow("número entero")
      expect(next).not.toHaveBeenCalled()
    })
    it.each([undefined, {}, { metadata: { gift: true } }])(
      "passes a body without quantity through (%p)",
      (body) => {
        const { call, next } = run(0, body)
        call()
        expect(next).toHaveBeenCalledTimes(1)
      }
    )
  })

  describe("route registration", () => {
    // defineMiddlewares normalizes `method` into a `methods` array.
    const routes = (middlewares.routes ?? []) as Array<{ matcher: string; method?: string; methods?: string[]; middlewares: unknown[] }>
    it("validates both cart line-item POST routes", () => {
      expect(routes.map((route) => `${route.methods?.join(",") ?? route.method} ${route.matcher}`)).toEqual(
        expect.arrayContaining([
          "POST /store/carts/:id/line-items",
          "POST /store/carts/:id/line-items/:line_id",
        ])
      )
    })
    it("does not require authentication for line items (anonymous carts keep working)", () => {
      const lineItemRoutes = routes.filter((route) => route.matcher.includes("/line-items"))
      expect(lineItemRoutes.every((route) => route.middlewares.length === 1)).toBe(true)
    })
    it("keeps customer authentication on checkout completion and payments", () => {
      for (const matcher of ["/store/carts/:id/complete", "/store/payment-collections", "/store/payment-collections/:id/payment-sessions"]) {
        const route = routes.find((candidate) => candidate.matcher === matcher)
        expect(route?.middlewares).toHaveLength(2)
      }
    })
  })
})
