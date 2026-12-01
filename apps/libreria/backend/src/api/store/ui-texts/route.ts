import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { singleBookstore } from "../../../lib/bookstore"

type StoreRecord = { default_sales_channel_id?: string | null; metadata?: Record<string, unknown> | null }

/** Only plain text values of store.metadata.ui_texts; nothing else from the metadata leaves. */
export function publicUiTexts(metadata: StoreRecord["metadata"]): Record<string, string> {
  const raw = metadata?.ui_texts
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
  return Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === "string"))
}

/**
 * Storefront texts edited in Medusa Admin (Settings → Store → Metadata → ui_texts).
 * Medusa v2 has no public GET /store, which is why the storefront got a 404.
 * On the shared backend the store's texts are Literaria's, so other channels get none.
 */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "store", fields: ["default_sales_channel_id", "metadata"], filters: {} })
  const store = (data as StoreRecord[])[0]
  const channels = req.publishable_key_context?.sales_channel_ids ?? []
  const own = singleBookstore() !== undefined || Boolean(store?.default_sales_channel_id && channels.includes(store.default_sales_channel_id))
  res.setHeader("Vary", "x-publishable-api-key")
  res.json({ ui_texts: own ? publicUiTexts(store?.metadata) : {} })
}
