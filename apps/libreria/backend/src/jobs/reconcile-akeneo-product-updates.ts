import type { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { drainAkeneoProductUpdates } from "../workflows/akeneo-sync/product-update-inbox"

export default async function reconcileAkeneoProductUpdates(container: MedusaContainer) {
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  if (!await db.schema.withSchema("public").hasTable("akeneo_product_update_inbox")) return
  await drainAkeneoProductUpdates(container)
}

export const config = {
  name: "reconcile-akeneo-product-updates",
  schedule: "* * * * *",
}
