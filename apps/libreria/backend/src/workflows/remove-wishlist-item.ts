import { createStep, StepResponse, createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { removeWishlistItem } from "../lib/wishlist"
import type { WishlistItemType } from "../modules/wishlist/models/wishlist-item"
type Input = { customer_id: string; sales_channel_id: string; product_id: string; type: WishlistItemType }
const removeItem = createStep("remove-customer-wishlist-item", async (input: Input, { container }) => new StepResponse(await removeWishlistItem(container, {
  customerId: input.customer_id, channelId: input.sales_channel_id, productId: input.product_id, type: input.type,
})))
export const removeWishlistItemWorkflow = createWorkflow("remove-customer-wishlist-item", (input: Input) => new WorkflowResponse(removeItem(input)))
