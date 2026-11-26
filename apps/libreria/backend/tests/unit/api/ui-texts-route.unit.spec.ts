import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { GET, publicUiTexts } from "../../../src/api/store/ui-texts/route"

const saved = { ...process.env }
afterEach(() => { process.env = { ...saved } })

const metadata = { ui_texts: { hero_season: "Vol. 08", hero_tagline: 7, manifesto_text: "Leer despacio" }, internal_token: "secret" }

function call(channels: string[], store: Record<string, unknown> | null = { default_sales_channel_id: "sc_default", metadata }) {
  const graph = jest.fn().mockResolvedValue({ data: store ? [store] : [] })
  const req = { publishable_key_context: { sales_channel_ids: channels }, scope: { resolve: () => ({ graph }) } } as unknown as AuthenticatedMedusaRequest
  const raw = { setHeader: jest.fn(), json: jest.fn() }
  return { graph, req, raw, res: raw as unknown as MedusaResponse }
}

test("only string ui_texts leave the store metadata", () => {
  expect(publicUiTexts(metadata)).toEqual({ hero_season: "Vol. 08", manifesto_text: "Leer despacio" })
  for (const value of [null, undefined, {}, { ui_texts: null }, { ui_texts: "text" }, { ui_texts: ["a"] }]) {
    expect(publicUiTexts(value as Record<string, unknown> | null | undefined)).toEqual({})
  }
})

test("the shared backend returns the store texts to Literaria's channel only", async () => {
  const own = call(["sc_default"])
  await GET(own.req, own.res)
  expect(own.graph).toHaveBeenCalledWith(expect.objectContaining({ entity: "store", fields: ["default_sales_channel_id", "metadata"] }))
  expect(own.raw.setHeader).toHaveBeenCalledWith("Vary", "x-publishable-api-key")
  expect(own.raw.json).toHaveBeenCalledWith({ ui_texts: { hero_season: "Vol. 08", manifesto_text: "Leer despacio" } })

  const other = call(["sc_books"])
  await GET(other.req, other.res)
  expect(other.raw.json).toHaveBeenCalledWith({ ui_texts: {} })

  const empty = call(["sc_default"], null)
  await GET(empty.req, empty.res)
  expect(empty.raw.json).toHaveBeenCalledWith({ ui_texts: {} })
})

test("a dedicated backend returns its own store texts", async () => {
  process.env.BOOKSTORE_ID = "filosofica"
  const state = call(["sc_own"])
  await GET(state.req, state.res)
  expect(state.raw.json).toHaveBeenCalledWith({ ui_texts: { hero_season: "Vol. 08", manifesto_text: "Leer despacio" } })
})
