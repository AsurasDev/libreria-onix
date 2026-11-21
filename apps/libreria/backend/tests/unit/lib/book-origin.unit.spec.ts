import type { MedusaContainer } from "@medusajs/framework/types"
import { bookOrigin, localOfferFromRecords, resolveBookOrigins } from "../../../src/lib/book-origin"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { WISHLIST_MODULE } from "../../../src/modules/wishlist"

const saved = { ...process.env }
afterEach(() => { process.env = { ...saved } })
const base = { segundazo: false, stage: null, localOffer: false, supplyOrigin: "import" }

describe("book origin precedence", () => {
  it("rejects malformed or ambiguous local offer records", () => {
    const variant={sku:'literaria-local-111',product_id:'p',manage_inventory:true,allow_backorder:false,
      prices:[{currency_code:'cop',amount:1}],inventory_items:[{inventory:{id:'ii'}}]}
    const item={id:'ii',sku:'literaria-local-111',metadata:{supply_type:'local',isbn:'111',erpnext_local_approval:'ok'}}
    expect(localOfferFromRecords('111','p',[],[],[])).toBe(false)
    expect(localOfferFromRecords('111','p',[variant],[item,{...item,id:'ii2'}],[])).toBe(false)
    expect(localOfferFromRecords('111','p',[{...variant,inventory_items:[]}],[item],[])).toBe(false)
    expect(localOfferFromRecords('111','p',[{...variant,inventory_items:[{inventory:{id:'other'}}]}],[item],[])).toBe(false)
    expect(localOfferFromRecords('111','p',[{...variant,prices:[]}],[item],[])).toBe(false)
  })
  it("Segundazo never offers interest, even for imported books with a stage", () => {
    expect(bookOrigin({ ...base, segundazo: true, stage: "camino", localOffer: true })).toEqual({ origin: null, stage: "camino", interest: false })
  })
  it("an arrived book stops asking for interest and is local only with a real offer", () => {
    expect(bookOrigin({ ...base, stage: "local" })).toEqual({ origin: "import", stage: "local", interest: false })
    expect(bookOrigin({ ...base, stage: "local", localOffer: true })).toEqual({ origin: "local", stage: "local", interest: false })
  })
  it("a real local offer beats the ERPNext import origin", () => {
    expect(bookOrigin({ ...base, localOffer: true })).toEqual({ origin: "local", stage: null, interest: false })
  })
  it("only imported books invite interest", () => {
    expect(bookOrigin({ ...base, stage: "evaluacion" })).toEqual({ origin: "import", stage: "evaluacion", interest: true })
    for (const supplyOrigin of ["national", undefined, null, "IMPORT"]) {
      expect(bookOrigin({ ...base, supplyOrigin })).toEqual({ origin: null, stage: null, interest: false })
    }
  })
})

describe("resolveBookOrigins", () => {
  function setup() {
    const graph = jest.fn().mockResolvedValue({ data: [{ sku: "literaria-local-111", product_id: "local", manage_inventory: true, allow_backorder: false,
      prices: [{ currency_code: "cop", amount: 30000 }], inventory_items: [{ inventory: { id: "ii" } }] }] })
    const inventory = {
      listInventoryItems: jest.fn().mockResolvedValue([{ id: "ii", sku: "literaria-local-111", metadata: { supply_type: "local", isbn: "111", erpnext_local_approval: "L-1" } }]),
      listInventoryLevels: jest.fn().mockResolvedValue([{ inventory_item_id: "ii", stocked_quantity: 3, reserved_quantity: 1 }]),
    }
    const service = { listBookImportStages: jest.fn().mockResolvedValue([{ product_id: "arrived", stage: "local" }, { product_id: "road", stage: "camino" }]) }
    const services: Record<string, unknown> = { [ContainerRegistrationKeys.QUERY]: { graph }, [Modules.INVENTORY]: inventory, [WISHLIST_MODULE]: service }
    return { scope: { resolve: (key: string) => services[key] } as unknown as MedusaContainer, graph, inventory, service }
  }
  const products = [
    { id: "local", metadata: { isbn: "111", erpnext_supply_origin: "import" } },
    { id: "road", metadata: { isbn: "222", erpnext_supply_origin: "import" } },
    { id: "arrived", metadata: { isbn: "333", erpnext_supply_origin: "import" } },
    { id: "national", metadata: { isbn: "444", erpnext_supply_origin: "national" } },
    { id: "untagged", metadata: null },
  ]

  it("resolves a whole page with one query per source", async () => {
    const { scope, graph, inventory, service } = setup()
    const origins = await resolveBookOrigins(scope, "channel", products)
    expect(Object.fromEntries(origins)).toEqual({
      local: { origin: "local", stage: null, interest: false },
      road: { origin: "import", stage: "camino", interest: true },
      arrived: { origin: "import", stage: "local", interest: false },
      national: { origin: null, stage: null, interest: false },
      untagged: { origin: null, stage: null, interest: false },
    })
    expect(service.listBookImportStages).toHaveBeenCalledTimes(1)
    expect(graph).toHaveBeenCalledTimes(1)
    expect(graph.mock.calls[0][0].filters.sku).toEqual(["literaria-local-111", "literaria-local-222", "literaria-local-333", "literaria-local-444"])
    expect(inventory.listInventoryItems).toHaveBeenCalledTimes(1)
    expect(inventory.listInventoryLevels).toHaveBeenCalledTimes(1)
  })
  it("does not look for local offers in Segundazo", async () => {
    process.env.SEGUNDAZO_SALES_CHANNEL_ID = "segundazo"
    const { scope, graph } = setup()
    const origins = await resolveBookOrigins(scope, "segundazo", products)
    expect([...origins.values()].every(origin => !origin.interest && origin.origin === null)).toBe(true)
    expect(graph).not.toHaveBeenCalled()
  })
  it("does nothing for an empty page", async () => {
    const { scope, service } = setup()
    expect((await resolveBookOrigins(scope, "channel", [])).size).toBe(0)
    expect(service.listBookImportStages).not.toHaveBeenCalled()
  })
})
