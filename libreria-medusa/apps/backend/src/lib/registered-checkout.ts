import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"

export async function requireRegisteredCustomer(scope: MedusaContainer, customerId?: string | null) {
  if (!customerId) {
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Inicia sesión con Google para comprar.")
  }
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "customer", fields: ["id", "has_account"], filters: { id: customerId },
  })
  if (!data[0]?.has_account) {
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Necesitas una cuenta registrada para comprar.")
  }
}
