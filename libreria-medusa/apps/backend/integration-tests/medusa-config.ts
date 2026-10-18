import { defineConfig } from "@medusajs/framework/utils"
export default defineConfig({
  admin: { disable: true },
  projectConfig: { databaseUrl: process.env.DATABASE_URL, http: { authCors: "", storeCors: "", adminCors: "", jwtSecret: "test-only-secret", cookieSecret: "test-only-cookie" } },
  modules: [{
    resolve: "@medusajs/medusa/payment",
    options: { providers: [{ resolve: "@literaria/medusa-payment-mercadopago", id: "mercadopago", options: {
      accessToken: "fixture-test-seller", webhookSecret: "fixture-webhook-secret", bindingSecret: "b".repeat(64), mode: "test",
      notificationUrl: "https://backend.example/hooks/mercadopago", returnUrl: "https://store.example/co/checkout/mercadopago",
    } }] },
  }],
})
