import { loadEnv, defineConfig } from "@medusajs/framework/utils"
loadEnv("development", process.cwd())
export default defineConfig({
  admin: { disable: true },
  projectConfig: { databaseUrl: process.env.DATABASE_URL, http: { authCors: "", storeCors: "", adminCors: "", jwtSecret: process.env.JWT_SECRET, cookieSecret: process.env.COOKIE_SECRET } },
  modules: [{
    resolve: "@medusajs/medusa/payment",
    options: { providers: [{ resolve: "@literaria/medusa-payment-mercadopago", id: "mercadopago", options: {
      accessToken: process.env.MERCADOPAGO_ACCESS_TOKEN, webhookSecret: process.env.MERCADOPAGO_WEBHOOK_SECRET, bindingSecret: process.env.MERCADOPAGO_BINDING_SECRET, mode: "test",
      notificationUrl: process.env.MERCADOPAGO_NOTIFICATION_URL, returnUrl: process.env.MERCADOPAGO_RETURN_URL,
    } }] },
  }],
})
