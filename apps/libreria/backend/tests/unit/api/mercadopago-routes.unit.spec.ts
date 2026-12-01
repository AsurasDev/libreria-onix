import type { AuthenticatedMedusaRequest, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { GET as paymentReturn } from "../../../src/api/hooks/mercadopago/return/route"
import { GET as ownedSession } from "../../../src/api/store/mercadopago/sessions/[id]/route"
import { MERCADOPAGO_PROVIDER_ID, ownedMercadoPagoSession } from "../../../src/lib/mercadopago"
import { storePaymentReturn } from "../../../src/lib/store-payment-return"

jest.mock("../../../src/lib/mercadopago", () => ({
  ...jest.requireActual("../../../src/lib/mercadopago"), ownedMercadoPagoSession: jest.fn(),
}))
jest.mock("../../../src/lib/store-payment-return", () => ({ storePaymentReturn: jest.fn() }))

function response() {
  const raw = { setHeader: jest.fn(), status: jest.fn().mockReturnThis(), json: jest.fn(), redirect: jest.fn() }
  return { raw, value: raw as unknown as MedusaResponse }
}

test("browser return validates the opaque id and redirects only a MercadoPago session", async () => {
  const payment = { retrievePaymentSession: jest.fn().mockResolvedValue({ provider_id: MERCADOPAGO_PROVIDER_ID, payment_collection_id: "pc_1" }) }
  const graph = jest.fn().mockImplementation(async ({ entity }: { entity: string }) => ({ data: entity === "payment_collection"
    ? [{ cart: { sales_channel_id: "sc_1" } }] : [{ default_sales_channel_id: "sc_1" }] }))
  const req = { query: { session_id: "payses_123" }, scope: { resolve: (key: string) => key === Modules.PAYMENT ? payment : { graph } } } as unknown as MedusaRequest
  const res = response()
  jest.mocked(storePaymentReturn).mockReturnValue("https://store.example/checkout/mercadopago?session_id=payses_123")
  await paymentReturn(req, res.value)
  expect(res.raw.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store")
  expect(res.raw.redirect).toHaveBeenCalledWith(302, "https://store.example/checkout/mercadopago?session_id=payses_123")

  const invalid = { ...req, query: { session_id: "../payment" } } as unknown as MedusaRequest
  const invalidRes = response(); await paymentReturn(invalid, invalidRes.value)
  expect(invalidRes.raw.status).toHaveBeenCalledWith(400)

  payment.retrievePaymentSession.mockResolvedValue({ provider_id: "other", payment_collection_id: "pc_1" })
  const foreignRes = response(); await paymentReturn(req, foreignRes.value)
  expect(foreignRes.raw.status).toHaveBeenCalledWith(404)
})

test("owned session exposes only checkout status and the linked order", async () => {
  jest.mocked(ownedMercadoPagoSession).mockResolvedValue({
    session: { status: "authorized", data: { mode: "test" } }, cart: { id: "cart_1" },
  } as never)
  const graph = jest.fn().mockResolvedValue({ data: [{ order_id: "order_1" }] })
  const req = { params: { id: "payses_123" }, auth_context: { actor_id: "cus_1" },
    scope: { resolve: (key: string) => key === ContainerRegistrationKeys.QUERY ? { graph } : undefined },
  } as unknown as AuthenticatedMedusaRequest
  const res = response(); await ownedSession(req, res.value)
  expect(ownedMercadoPagoSession).toHaveBeenCalledWith(req.scope, "payses_123", "cus_1")
  expect(graph).toHaveBeenCalledWith({ entity: "order_cart", fields: ["order_id"], filters: { cart_id: "cart_1" } })
  expect(res.raw.json).toHaveBeenCalledWith({ cart_id: "cart_1", status: "authorized", order_id: "order_1", test_mode: true })
})

test("a dedicated backend returns the buyer to its own storefront", async () => {
  process.env.BOOKSTORE_ID = "filosofica"
  process.env.STOREFRONT_URL = "https://own.example"
  try {
    const payment = { retrievePaymentSession: jest.fn().mockResolvedValue({ provider_id: MERCADOPAGO_PROVIDER_ID, payment_collection_id: "pc_1" }) }
    const graph = jest.fn().mockImplementation(async ({ entity }: { entity: string }) => ({ data: entity === "payment_collection"
      ? [{ cart: { sales_channel_id: "sc_own" } }] : [{ default_sales_channel_id: "sc_own" }] }))
    const req = { query: { session_id: "payses_123" }, scope: { resolve: (key: string) => key === Modules.PAYMENT ? payment : { graph } } } as unknown as MedusaRequest
    jest.mocked(storePaymentReturn).mockReturnValue("https://own.example/checkout/mercadopago?session_id=payses_123")
    await paymentReturn(req, response().value)
    expect(storePaymentReturn).toHaveBeenLastCalledWith({ sessionId: "payses_123", channelId: "sc_own",
      literariaChannelId: "sc_own", literariaUrl: "https://own.example" })
  } finally { delete process.env.BOOKSTORE_ID; delete process.env.STOREFRONT_URL }
})
