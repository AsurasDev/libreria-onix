import { MedusaContainer } from "@medusajs/framework"
import { provisionBookstore } from "./segundazo-store"
export default async function provision({ container }: { container: MedusaContainer }) {
  await provisionBookstore(container, "Filosófica", "FILOSOFICA_SALES_CHANNEL_ID")
}
