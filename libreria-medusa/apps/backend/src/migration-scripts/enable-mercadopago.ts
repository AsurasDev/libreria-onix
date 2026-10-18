import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { updateRegionsWorkflow } from "@medusajs/medusa/core-flows"

export default async function enableMercadoPago({ container }: { container: MedusaContainer }) {
  if (process.env.MERCADOPAGO_ENABLED !== "true") throw new Error("Configure Mercado Pago before enabling it in a region")
  const region = container.resolve(Modules.REGION)
  const regions = await region.listRegions({ currency_code: "cop" }, { relations: ["countries"] })
  const colombia = regions.filter(r => r.countries?.some(c => c.iso_2 === "co"))
  if (colombia.length !== 1) throw new Error("Expected one COP region containing Colombia")
  // Replace manual checkout explicitly; preserve every other region setting.
  await updateRegionsWorkflow(container).run({ input: { selector: { id: colombia[0].id }, update: { payment_providers: ["pp_mercadopago_mercadopago"] } } })
}
