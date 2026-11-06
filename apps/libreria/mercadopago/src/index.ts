import { ModuleProvider, Modules } from "@medusajs/framework/utils"
import MercadoPagoProvider from "./service"
export { default as MercadoPagoProvider } from "./service"
export { verifyWebhookSignature } from "./security"
export default ModuleProvider(Modules.PAYMENT, { services: [MercadoPagoProvider] })
