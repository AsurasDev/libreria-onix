import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createCartWorkflow, createRegionsWorkflow, createPaymentCollectionForCartWorkflow } from "@medusajs/medusa/core-flows"
import { createHmac } from "node:crypto"
import { processMercadoPagoWebhook, ownedMercadoPagoSession } from "../../../src/lib/mercadopago"

jest.setTimeout(120000)
let preference: any
let providerPayment: any
let requestCount = 0
const realFetch = global.fetch
const signature = () => ({
  "x-request-id": "fixture-request",
  "x-signature": `ts=1700000000,v1=${createHmac("sha256", "fixture-webhook-secret").update("id:987;request-id:fixture-request;ts:1700000000;").digest("hex")}`,
})
medusaIntegrationTestRunner({
  medusaConfigFile: `${process.cwd()}/tests/integration`, dbName: "medusa_mp_integration",
  hooks: { beforeServerStart: async () => {
    global.fetch = (async (url: any, init: any) => {
      if (!String(url).startsWith("https://api.mercadopago.com")) return realFetch(url, init)
      requestCount++
      const path = new URL(String(url)).pathname
      const body = init?.body ? JSON.parse(init.body) : null
      let result: any
      if (path === "/users/me") result = { id: 123, site_id: "MCO", tags: ["test_user"] }
      else if (path === "/checkout/preferences" && init.method === "POST") {
        preference = body; result = { id: "123-pref", init_point: "https://www.mercadopago.com.co/checkout/v1/redirect?pref_id=123-pref" }
      } else if (path === "/v1/payments/search") result = { results: providerPayment ? [providerPayment] : [] }
      else if (path === "/v1/payments/987") result = providerPayment
      else if (path === "/v1/payments/987/refunds") result = { id: 456, amount: body.amount, status: "approved" }
      else if (path === "/checkout/preferences/123-pref") result = { id: "123-pref" }
      else throw new Error(`Unexpected Mercado Pago fixture path ${path}`)
      return new Response(JSON.stringify(result), { status: 200, headers: { "Content-Type": "application/json" } })
    }) as any
  } },
  testSuite: ({ getContainer, api }) => {
    afterAll(() => { global.fetch = realFetch })
    it("creates a real Medusa order exactly once after a signed payment, retains pending carts, and refunds", async () => {
      const container = getContainer()
      const customer = await container.resolve(Modules.CUSTOMER).createCustomers({ email: "mp-buyer@example.com", has_account: true })
      const channel = await container.resolve(Modules.SALES_CHANNEL).createSalesChannels({ name: "MP test" })
      const { result: regions } = await createRegionsWorkflow(container).run({ input: { regions: [{ name: "Colombia test", currency_code: "cop", countries: ["co"], automatic_taxes: false, payment_providers: ["pp_mercadopago_mercadopago"] }] } })
      const { result: cart } = await createCartWorkflow(container).run({ input: {
        region_id: regions[0].id, sales_channel_id: channel.id, customer_id: customer.id, email: customer.email,
        shipping_address: { first_name: "Test", last_name: "Buyer", address_1: "Test address", city: "Bogota", country_code: "co", postal_code: "110111" },
        billing_address: { first_name: "Test", last_name: "Buyer", address_1: "Test address", city: "Bogota", country_code: "co", postal_code: "110111" },
        items: [{ title: "Libro de prueba", quantity: 1, unit_price: 100000, requires_shipping: false }],
      } })
      const { result: collection } = await createPaymentCollectionForCartWorkflow(container).run({ input: { cart_id: cart.id } })
      const payment = container.resolve(Modules.PAYMENT)
      const session = await payment.createPaymentSession(collection.id, { provider_id: "pp_mercadopago_mercadopago", amount: 100000, currency_code: "cop", data: {} })
      expect(session.data.expected_amount).toBe(100000)
      expect(preference.items[0].unit_price).toBe(100000)
      providerPayment = { id: 987, status: "pending", transaction_amount: 100000, currency_id: "COP", collector_id: 123, live_mode: false, external_reference: session.id, metadata: preference.metadata }
      const payload = { data: { type: "payment", data: { id: 987 } }, headers: signature(), rawData: "" }
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      await api.post("/hooks/mercadopago?data.id=987", payload.data, { headers: signature() })
      expect((await query.graph({ entity: "order_cart", fields: ["order_id"], filters: { cart_id: cart.id } })).data).toHaveLength(0)
      await expect(ownedMercadoPagoSession(container, session.id, "cus_other")).rejects.toThrow("cuenta")
      expect((await ownedMercadoPagoSession(container, session.id, customer.id)).cart.id).toBe(cart.id)
      const previous = requestCount
      await expect(processMercadoPagoWebhook(container, { ...payload, headers: {} })).rejects.toThrow("signature")
      expect(requestCount).toBe(previous)
      await expect(api.post("/hooks/mercadopago?data.id=999", payload.data, { headers: signature() })).rejects.toMatchObject({ response: { status: 400 } })
      providerPayment.transaction_amount = 1
      await expect(api.post("/hooks/mercadopago?data.id=987", payload.data, { headers: signature() })).rejects.toMatchObject({ response: { status: 400 } })
      providerPayment.transaction_amount = 100000
      providerPayment.status = "approved"
      await api.post("/hooks/mercadopago?data.id=987", payload.data, { headers: signature() })
      await api.post("/hooks/mercadopago?data.id=987", payload.data, { headers: signature() })
      const { data: links } = await query.graph({ entity: "order_cart", fields: ["order_id"], filters: { cart_id: cart.id } })
      expect(links).toHaveLength(1)
      const payments = await payment.listPayments({ payment_session_id: session.id })
      expect(payments).toHaveLength(1)
      expect(payments[0].captured_at).toBeTruthy()
      const refunded = await payment.refundPayment({ payment_id: payments[0].id, amount: 20000 })
      expect(refunded.data?.last_refund_id).toBe(456)
    })
  },
})
