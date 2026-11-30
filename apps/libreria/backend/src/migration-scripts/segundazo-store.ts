import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { singleBookstore } from "../lib/bookstore"
import { createSalesChannelsWorkflow, createApiKeysWorkflow, linkSalesChannelsToApiKeyWorkflow, linkSalesChannelsToStockLocationWorkflow } from "@medusajs/medusa/core-flows"

/** Explicit, idempotent provisioning; does not change the default Literaria store. */
export async function provisionBookstore(container: MedusaContainer, name: string, environmentKey: string) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  // A dedicated backend (ADR 0002) sells in its store's default channel only:
  // an extra channel and key here would belong to no storefront.
  const single = singleBookstore()
  if (single) {
    logger.info(`BOOKSTORE_ID=${single}: no se crea el canal ${name}; este backend usa su canal por defecto.`)
    return
  }
  const { data: locations } = await query.graph({ entity: "stock_location", fields: ["id", "name", "sales_channels.id"], filters: {} })
  const location = locations.find(l => l.name === "warehouse-co")
  if (!location) throw new Error("Configura primero warehouse-co y los defaults de Colombia.")
  const { data: channels } = await query.graph({ entity: "sales_channel", fields: ["id", "name"], filters: { name: name } })
  let channel: { id: string } | undefined = channels[0]
  if (!channel) {
    const { result } = await createSalesChannelsWorkflow(container).run({ input: { salesChannelsData: [{ name: name, description: name }] } })
    channel = result[0]
  }
  if (!location.sales_channels?.some(c => c?.id === channel!.id)) await linkSalesChannelsToStockLocationWorkflow(container).run({ input: { id: location.id, add: [channel.id] } })
  const { data: keys } = await query.graph({ entity: "api_key", fields: ["id", "title", "type", "sales_channels.id"], filters: { type: "publishable" } })
  const existing = keys.find(k => k.title === name)
  let keyId = existing?.id
  if (!keyId) {
    const { result } = await createApiKeysWorkflow(container).run({ input: { api_keys: [{ title: name, type: "publishable", created_by: "" }] } })
    keyId = result[0].id
  }
  await linkSalesChannelsToApiKeyWorkflow(container).run({ input: { id: keyId!, add: existing?.sales_channels?.some(c => c?.id === channel!.id) ? [] : [channel.id], remove: existing?.sales_channels?.filter(c => c?.id && c.id !== channel!.id).map(c => c!.id) ?? [] } })
  logger.info(`${environmentKey}=${channel.id}; clave publicable: ${keyId}. Consulta su token en Administración > Ajustes > Claves API.`)
}

export default async function provision({ container }: { container: MedusaContainer }) {
  await provisionBookstore(container, "Segundazo Libros", "SEGUNDAZO_SALES_CHANNEL_ID")
}
