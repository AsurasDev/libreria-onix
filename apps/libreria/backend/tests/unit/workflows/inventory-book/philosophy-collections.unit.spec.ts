import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows"
import assignPhilosophyCollections from "../../../../src/workflows/inventory-book/assign-philosophy-collections"
import {
  filosoficaCollectionSlug,
  normalizeThemaCode,
  philosophyCollectionSlug,
  planPhilosophyCollections,
  PHILOSOPHY_COLLECTION_SLUGS,
  WITHOUT_COLLECTION,
} from "../../../../src/workflows/inventory-book/philosophy-collections"

jest.mock("@medusajs/medusa/core-flows", () => ({ updateProductsWorkflow: jest.fn() }))

describe("philosophyCollectionSlug", () => {
  it("keeps the eight slugs of the Filosófica home", () => {
    expect(PHILOSOPHY_COLLECTION_SLUGS).toEqual(
      ["antigua", "moderna", "contemporanea", "etica", "latinoamericana", "estetica", "ensayo", "nuevos"])
  })

  it.each([
    [["QDHA"], "antigua"],
    [["QDHH"], "moderna"],
    [["QDHM"], "moderna"],
    [["QDHR1"], "moderna"],
    [["QDHR3"], "contemporanea"],
    [["QDHR5"], "contemporanea"],
    [["QDHR7"], "contemporanea"],
    [["QDHR9"], "contemporanea"],
    [["QDTQ"], "etica"],
    [["QDTS"], "etica"],
    [["QDTS1"], "etica"],
    [["QDTN"], "estetica"],
    [["DNL"], "ensayo"],
    [["QDX"], "ensayo"],
    [["QDXB"], "ensayo"],
    [["QDHR5", "1KLSC"], "latinoamericana"],
    [["QD", "1KJC"], "latinoamericana"],
  ])("maps %j to %s", (subjects, slug) => {
    expect(philosophyCollectionSlug(subjects)).toBe(slug)
  })

  it.each([
    [[]],
    [["FBA", "DNC"]],
    [["QD"]],
    [["QDH", "QDT"]],
    [["QDHC", "QDHF", "QDHK", "QDHL", "QDHP"]],
    [["QDHR"]],
    [["QDTJ", "QDTK", "QDTL", "QDTM"]],
    [["FBA", "1KLSC"]],
  ])("leaves %j without a collection", (subjects) => {
    expect(philosophyCollectionSlug(subjects)).toBeUndefined()
  })

  it("never derives nuevos and ignores invalid entries", () => {
    expect(philosophyCollectionSlug(undefined)).toBeUndefined()
    expect(philosophyCollectionSlug(null)).toBeUndefined()
    expect(philosophyCollectionSlug([1, null, " ", "nuevos"])).toBeUndefined()
  })

  it("applies the priority order regardless of subject order", () => {
    expect(philosophyCollectionSlug(["QDHA", "QDTQ"])).toBe("etica")
    expect(philosophyCollectionSlug(["QDTQ", "QDHA"])).toBe("etica")
    expect(philosophyCollectionSlug(["QDTN", "QDTS"])).toBe("estetica")
    expect(philosophyCollectionSlug(["DNL", "QDHR5"])).toBe("contemporanea")
    expect(philosophyCollectionSlug(["QDTN", "1KLSA"])).toBe("latinoamericana")
    expect(philosophyCollectionSlug(["QDHA", "QDHM"])).toBe("antigua")
  })

  it("reads the Akeneo option codes, which use _ instead of -", () => {
    expect(normalizeThemaCode(" 1klsc_co_bda ")).toBe("1KLSC-CO-BDA")
    expect(philosophyCollectionSlug(["qdhr9", "1KLSC_CO_BDA"])).toBe("latinoamericana")
  })

  it("keeps a manual nuevos and clears a slug that no longer fits", () => {
    expect(filosoficaCollectionSlug("nuevos", ["QDHA"])).toBe("nuevos")
    expect(filosoficaCollectionSlug("ensayo", ["QDHA"])).toBe("antigua")
    expect(filosoficaCollectionSlug("ficcion", ["FBA"])).toBeNull()
    expect(filosoficaCollectionSlug(undefined, undefined)).toBeNull()
  })
})

const products = [
  { id: "p3", handle: "filosofica-3", metadata: { bookstore_id: "filosofica", subjects: ["FBA"], collection_slug: "ficcion" } },
  { id: "p1", handle: "filosofica-1", metadata: { bookstore_id: "filosofica", subjects: ["QDHA"], retained: true } },
  { id: "p2", handle: "filosofica-2", metadata: { bookstore_id: "filosofica", subjects: ["QDTN"], collection_slug: "estetica" } },
  { id: "p4", handle: null, metadata: { bookstore_id: "filosofica", collection_slug: "nuevos" } },
  { id: "p5", metadata: { bookstore_id: "filosofica", subjects: "QDHA", collection_slug: " " } },
  { id: "lit", handle: "9788433980830", metadata: { bookstore_id: "literaria", subjects: ["QDHA"], collection_slug: "ensayo" } },
  { id: "bare", metadata: null },
]

describe("planPhilosophyCollections", () => {
  it("plans only Filosófica products, in a stable order, without touching correct values", () => {
    expect(planPhilosophyCollections(products)).toEqual({
      checked: 5,
      changes: [
        { id: "p1", handle: "filosofica-1", from: null, to: "antigua" },
        { id: "p3", handle: "filosofica-3", from: "ficcion", to: null },
      ],
      totals: { antigua: 1, estetica: 1, nuevos: 1, [WITHOUT_COLLECTION]: 2 },
    })
  })
})

describe("assignPhilosophyCollections", () => {
  const setup = () => {
    const run = jest.fn().mockResolvedValue({})
    jest.mocked(updateProductsWorkflow).mockReturnValue({ run } as never)
    const graph = jest.fn().mockResolvedValue({ data: products })
    const logger = { info: jest.fn() }
    const dependencies: Record<string, unknown> = {
      [ContainerRegistrationKeys.LOGGER]: logger, [ContainerRegistrationKeys.QUERY]: { graph },
    }
    const container = { resolve: jest.fn((key: string) => dependencies[key]) } as never
    return { container, run, graph, logger }
  }

  beforeEach(() => jest.clearAllMocks())

  it("is a dry run by default", async () => {
    const { container, logger, graph } = setup()
    const plan = await assignPhilosophyCollections({ container })
    expect(plan.changes).toHaveLength(2)
    expect(graph).toHaveBeenCalledWith(expect.objectContaining({ entity: "product", fields: ["id", "handle", "metadata"] }))
    expect(updateProductsWorkflow).not.toHaveBeenCalled()
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("Simulación"))
    expect(logger.info).toHaveBeenCalledWith("[colecciones] filosofica-1: — → antigua")
    expect(logger.info).toHaveBeenCalledWith("[colecciones] filosofica-3: ficcion → —")
  })

  it("writes only the planned changes and keeps the other metadata with apply", async () => {
    const { container, run } = setup()
    await assignPhilosophyCollections({ container, args: ["apply"] })
    expect(run).toHaveBeenCalledWith({ input: { products: [
      { id: "p1", metadata: { bookstore_id: "filosofica", subjects: ["QDHA"], retained: true, collection_slug: "antigua" } },
      { id: "p3", metadata: { bookstore_id: "filosofica", subjects: ["FBA"], collection_slug: null } },
    ] } })
  })

  it("does not call the workflow when nothing changes", async () => {
    const { container, graph } = setup()
    graph.mockResolvedValue({ data: [products[2]] })
    const plan = await assignPhilosophyCollections({ container, args: ["apply"] })
    expect(plan.changes).toEqual([])
    expect(updateProductsWorkflow).not.toHaveBeenCalled()
  })
})
