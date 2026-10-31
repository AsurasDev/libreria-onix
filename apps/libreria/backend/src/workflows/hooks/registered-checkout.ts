import { completeCartWorkflow } from "@medusajs/medusa/core-flows"
import { requireRegisteredCustomer } from "../../lib/registered-checkout"

// Applies also when a payment webhook completes a cart without an HTTP customer session.
completeCartWorkflow.hooks.validate(async ({ cart }, { container }) => {
  await requireRegisteredCustomer(container, cart.customer_id)
})
