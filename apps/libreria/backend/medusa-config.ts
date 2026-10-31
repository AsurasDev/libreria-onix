import { loadEnv, defineConfig, Modules } from '@medusajs/framework/utils'

loadEnv(process.env.NODE_ENV || 'development', process.cwd())

const authProviders: Array<Record<string, unknown>> = [
  {
    resolve: "@medusajs/medusa/auth-emailpass",
    id: "emailpass",
  },
]

const modules: Array<Record<string, unknown>> = [
  { resolve: "./src/modules/wishlist" },
  { resolve: "./src/modules/search-insights" },
  {
    resolve: "@medusajs/medusa/auth",
    options: {
      providers: authProviders,
    },
  },
  {
    resolve: "./src/modules/currency-equivalence",
  },
]

// E-mail for "Me interesa que lo traigan": local logging by default (development, CI).
// Production picks its provider through NOTIFICATION_PROVIDER; see .env.template.
modules.push({
  resolve: "@medusajs/medusa/notification",
  options: {
    providers: [process.env.NOTIFICATION_PROVIDER === "sendgrid" ? {
      resolve: "@medusajs/medusa/notification-sendgrid",
      id: "sendgrid",
      options: {
        channels: ["email"],
        api_key: process.env.SENDGRID_API_KEY,
        from: process.env.NOTIFICATION_FROM_EMAIL,
      },
    } : {
      resolve: "@medusajs/medusa/notification-local",
      id: "local",
      options: { channels: ["email"] },
    }],
  },
})

if (process.env.MERCADOPAGO_ENABLED === "true") {
  modules.push({
    resolve: "@medusajs/medusa/payment",
    options: {
      providers: [{
        resolve: "@literaria/medusa-payment-mercadopago",
        id: "mercadopago",
        options: {
          accessToken: process.env.MERCADOPAGO_ACCESS_TOKEN,
          webhookSecret: process.env.MERCADOPAGO_WEBHOOK_SECRET,
          bindingSecret: process.env.MERCADOPAGO_BINDING_SECRET,
          mode: process.env.MERCADOPAGO_MODE || "test",
          notificationUrl: process.env.MERCADOPAGO_NOTIFICATION_URL,
          returnUrl: process.env.MERCADOPAGO_RETURN_URL,
        },
      }],
    },
  })
}

if (process.env.REDIS_URL) {
  modules.push({
    resolve: "@medusajs/medusa/locking",
    options: {
      providers: [
        {
          resolve: "@medusajs/medusa/locking-redis",
          id: "locking-redis",
          is_default: true,
          options: { redisUrl: process.env.REDIS_URL },
        },
      ],
    },
  })
}

if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  authProviders.push({
    resolve: "@medusajs/medusa/auth-google",
    id: "google",
    options: {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackUrl: process.env.GOOGLE_CALLBACK_URL,
    },
  })
}

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    redisUrl: process.env.REDIS_URL,
    http: {
      authMethodsPerActor: { customer: ["google"], user: ["emailpass"] },
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET || "supersecret",
      cookieSecret: process.env.COOKIE_SECRET || "supersecret",
    }
  },
  modules,
})
