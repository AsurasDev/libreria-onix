import { createStep, StepResponse, createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { addWishlistItem } from "../lib/wishlist"
import type { WishlistItemType } from "../modules/wishlist/models/wishlist-item"
type Input = { customer_id: string; sales_channel_id: string; product_id: string; type: WishlistItemType; notify?: boolean }
const addItem = createStep("add-customer-wishlist-item", async (input: Input, { container }) => new StepResponse(await addWishlistItem(container, {
  customerId: input.customer_id, channelId: input.sales_channel_id, productId: input.product_id, type: input.type, notify: input.notify,
})))
export const addWishlistItemWorkflow = createWorkflow("add-customer-wishlist-item", (input: Input) => new WorkflowResponse(addItem(input)))
