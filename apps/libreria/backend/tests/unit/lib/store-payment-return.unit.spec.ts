import { storePaymentReturn } from "../../../src/lib/store-payment-return"
const config = { sessionId: "payses_123", literariaChannelId: "sc_new", segundazoChannelId: "sc_used",
  literariaUrl: "https://literaria.example", segundazoUrl: "https://segundazo.example" }
it("returns the buyer to the storefront that owns the cart", () => {
  expect(storePaymentReturn({ ...config, channelId: "sc_used" })).toBe("https://segundazo.example/checkout/mercadopago?session_id=payses_123")
  expect(storePaymentReturn({ ...config, channelId: "sc_new" })).toBe("https://literaria.example/checkout/mercadopago?session_id=payses_123")
})
it("rejects unknown channels, missing configuration and unsafe return origins", () => {
  for (const patch of [{ channelId: "other" }, { segundazoUrl: undefined }, { segundazoUrl: "http://example.com" }, { segundazoUrl: "https://user:pass@example.com" }, { sessionId: "https://external.test" }]) {
    expect(() => storePaymentReturn({ ...config, channelId: "sc_used", ...patch })).toThrow()
  }
})
it("returns Filosófica payments to its own storefront", () => {
  expect(storePaymentReturn({ ...config, channelId: "sc_philosophy", filosoficaChannelId: "sc_philosophy", filosoficaUrl: "https://filosofica.example" })).toBe("https://filosofica.example/checkout/mercadopago?session_id=payses_123")
  expect(() => storePaymentReturn({ ...config, channelId: "sc_philosophy", filosoficaChannelId: "sc_philosophy" })).toThrow()
})
