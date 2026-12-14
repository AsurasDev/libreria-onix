import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { AKENEO_PRODUCT_UPDATE_QUEUED, drainAkeneoProductUpdates } from "../workflows/akeneo-sync/product-update-inbox"

export default async function akeneoProductUpdateQueued({ container }: SubscriberArgs) {
  await drainAkeneoProductUpdates(container)
}

export const config: SubscriberConfig = {
  event: AKENEO_PRODUCT_UPDATE_QUEUED,
  context: { subscriberId: "akeneo-product-update-queued" },
}
