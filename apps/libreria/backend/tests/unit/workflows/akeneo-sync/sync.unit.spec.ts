import { ContainerRegistrationKeys, ProductStatus } from "@medusajs/framework/utils"
import {
  createProductCategoriesWorkflow,
  deleteProductsWorkflow,
  updateProductCategoriesWorkflow,
  updateProductsWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  findCategoryByAkeneoCode,
  findProductByAkeneoCode,
} from "../../../../src/workflows/akeneo-sync/find-by-akeneo-code"
import { syncAuthor, unpublishAuthor } from "../../../../src/workflows/akeneo-sync/sync-author"
import { syncCategory, unpublishCategory } from "../../../../src/workflows/akeneo-sync/sync-category"
import { syncProduct, unpublishProduct } from "../../../../src/workflows/akeneo-sync/sync-product"
import {
  publisherHandle,
  syncPublisherCategory,
} from "../../../../src/workflows/akeneo-sync/sync-publisher"
import {
  syncDirectusAuthor,
  syncDirectusPublisher,
} from "../../../../src/workflows/inventory-book/sync-directus-parties"

jest.mock("@medusajs/medusa/core-flows", () => ({
  createProductCategoriesWorkflow: jest.fn(),
  deleteProductsWorkflow: jest.fn(),
  updateProductCategoriesWorkflow: jest.fn(),
  updateProductsWorkflow: jest.fn(),
}))

const workflow = (result?: unknown) => ({
  run: jest.fn().mockResolvedValue(result === undefined ? {} : { result }),
})

function fixture(responses: unknown[]) {
  const logger = { info: jest.fn(), warn: jest.fn() }
  const graph = jest.fn()
  for (const response of responses) graph.mockResolvedValueOnce({ data: response })
  const container = { resolve: jest.fn((key: string) =>
    key === ContainerRegistrationKeys.LOGGER ? logger : { graph }) } as never
  return { container, graph, logger }
}

beforeEach(() => jest.clearAllMocks())

test("Akeneo correlation lookups return the first matching owned record or null", async () => {
  const state = fixture([
    [{ id: "product", title: "Book", metadata: { akeneo_code: "book" } }],
    [],
    [{ id: "category", metadata: null }],
    [],
  ])
  await expect(findProductByAkeneoCode(state.container, "book")).resolves.toEqual(
    expect.objectContaining({ id: "product" })
  )
  await expect(findProductByAkeneoCode(state.container, "missing")).resolves.toBeNull()
  await expect(findCategoryByAkeneoCode(state.container, "category")).resolves.toEqual({
    id: "category", metadata: null,
  })
  await expect(findCategoryByAkeneoCode(state.container, "missing")).resolves.toBeNull()
  expect(state.graph).toHaveBeenCalledWith(expect.objectContaining({
    filters: { metadata: { akeneo_code: "book" } },
  }))
})

test("author sync creates its parent and author, then updates correlated records", async () => {
  const createParent = workflow([{ id: "parent" }])
  const createAuthor = workflow([{ id: "author" }])
  const update = workflow()
  jest.mocked(createProductCategoriesWorkflow)
    .mockReturnValueOnce(createParent as never)
    .mockReturnValueOnce(createAuthor as never)
  jest.mocked(updateProductCategoriesWorkflow).mockReturnValue(update as never)
  const created = fixture([[], []])
  await syncAuthor(created.container, {
    code: "gabriel-garcia-marquez",
    labels: { es: "Gabriel García Márquez" },
    values: {
      country: [{ data: "CO" }], born: [{ data: "1927" }],
      bio: [{ data: "Novelista" }], photo: [{ data: "https://img.test/gabo.jpg" }],
    },
  })
  expect(createAuthor.run).toHaveBeenCalledWith({ input: { product_categories: [
    expect.objectContaining({
      handle: "gabriel-garcia-marquez", parent_category_id: "parent",
      thumbnail: "https://img.test/gabo.jpg",
      metadata: expect.objectContaining({ akeneo_code: "gabriel-garcia-marquez", country: "CO" }),
    }),
  ] } })

  const existing = fixture([[{ id: "parent", handle: "autores" }], [{ id: "author", metadata: {} }]])
  await syncAuthor(existing.container, { code: "author", labels: { en: "Existing Author" } })
  expect(update.run).toHaveBeenCalledWith({ input: {
    selector: { id: "author" },
    update: expect.objectContaining({ name: "Existing Author", handle: "existing-author" }),
  } })
})

test("author unpublish is idempotent and preserves the category", async () => {
  const update = workflow()
  jest.mocked(updateProductCategoriesWorkflow).mockReturnValue(update as never)
  const state = fixture([[], [{ id: "author", metadata: {} }]])
  await unpublishAuthor(state.container, "missing")
  expect(state.logger.warn).toHaveBeenCalledWith(expect.stringContaining("unknown author"))
  await unpublishAuthor(state.container, "author")
  expect(update.run).toHaveBeenCalledWith({ input: {
    selector: { id: "author" }, update: { is_active: false },
  } })
})

test("category sync resolves its parent before create and updates an existing root", async () => {
  const create = workflow([{ id: "child" }])
  const update = workflow()
  jest.mocked(createProductCategoriesWorkflow).mockReturnValue(create as never)
  jest.mocked(updateProductCategoriesWorkflow).mockReturnValue(update as never)
  const child = fixture([[{ id: "parent", metadata: {} }], []])
  await syncCategory(child.container, { code: "fiction", parent: "books", labels: { es: "Ficción" } })
  expect(create.run).toHaveBeenCalledWith({ input: { product_categories: [
    expect.objectContaining({ handle: "fiction", parent_category_id: "parent" }),
  ] } })

  const root = fixture([[{ id: "category", metadata: {} }]])
  await syncCategory(root.container, { code: "essays", labels: { en: "Essays" } })
  expect(update.run).toHaveBeenCalledWith({ input: {
    selector: { id: "category" },
    update: { name: "Essays", metadata: { akeneo_code: "essays" } },
  } })
})

test("category unpublish skips missing records and deactivates existing records", async () => {
  const update = workflow()
  jest.mocked(updateProductCategoriesWorkflow).mockReturnValue(update as never)
  const state = fixture([[], [{ id: "category", metadata: {} }]])
  await unpublishCategory(state.container, "missing")
  await unpublishCategory(state.container, "category")
  expect(state.logger.warn).toHaveBeenCalledWith(expect.stringContaining("unknown category"))
  expect(update.run).toHaveBeenCalledWith({ input: {
    selector: { id: "category" }, update: { is_active: false },
  } })
})

test("publisher sync correlates by handle before creating and preserves existing metadata", async () => {
  expect(publisherHandle("  Páginas de Espuma! ")).toBe("paginas-de-espuma")
  const update = workflow()
  const create = workflow([{ id: "new-publisher" }])
  jest.mocked(updateProductCategoriesWorkflow).mockReturnValue(update as never)
  jest.mocked(createProductCategoriesWorkflow).mockReturnValue(create as never)

  const byHandle = fixture([
    [{ id: "parent", handle: "editoriales" }],
    [],
    [{ id: "publisher", handle: "anagrama", metadata: { retained: true }, parent_category: { handle: "editoriales" } }],
  ])
  await expect(syncPublisherCategory(byHandle.container, "ANA", "Anagrama", "https://logo.test/a.png"))
    .resolves.toBe("publisher")
  expect(update.run).toHaveBeenCalledWith({ input: {
    selector: { id: "publisher" },
    update: expect.objectContaining({ metadata: expect.objectContaining({
      retained: true, akeneo_code: "publisher:ANA", logo: "https://logo.test/a.png",
    }) }),
  } })

  const missing = fixture([[], [], []])
  jest.mocked(createProductCategoriesWorkflow)
    .mockReturnValueOnce(workflow([{ id: "parent" }]) as never)
    .mockReturnValueOnce(create as never)
  await expect(syncPublisherCategory(missing.container, "NEW", "***"))
    .resolves.toBe("new-publisher")
  expect(create.run).toHaveBeenCalledWith({ input: { product_categories: [
    expect.objectContaining({ handle: "new", parent_category_id: "parent" }),
  ] } })
})

test("product events cannot create catalog and removal deletes only marked E2E fixtures", async () => {
  await expect(syncProduct({} as never, { identifier: "book", enabled: true }))
    .rejects.toThrow("única entrada autorizada")
  const remove = workflow()
  const update = workflow()
  jest.mocked(deleteProductsWorkflow).mockReturnValue(remove as never)
  jest.mocked(updateProductsWorkflow).mockReturnValue(update as never)
  const state = fixture([[
    { id: "fixture", title: "PW-RWY-Book", metadata: { e2e_run_id: "pw-rwy-123" } },
    { id: "real", title: "Real book", metadata: { e2e_run_id: "not-a-fixture" } },
  ]])
  await unpublishProduct(state.container, "book")
  expect(remove.run).toHaveBeenCalledWith({ input: { ids: ["fixture"] } })
  expect(update.run).toHaveBeenCalledWith({ input: { products: [{
    id: "real", status: ProductStatus.DRAFT,
  }] } })
})

test("Directus parties create missing parents and categories with durable correlation metadata", async () => {
  const parent = workflow([{ id: "parent" }])
  const category = workflow([{ id: "category" }])
  jest.mocked(createProductCategoriesWorkflow)
    .mockReturnValueOnce(parent as never)
    .mockReturnValueOnce(category as never)
  const author = fixture([[], [], []])
  await expect(syncDirectusAuthor(author.container, {
    id: "author-id", name: "Álvaro Mutis", biography: "Poeta",
    image: { url: "https://img.test/mutis.jpg", source: "directus" },
  })).resolves.toBe("category")
  expect(category.run).toHaveBeenCalledWith({ input: { product_categories: [expect.objectContaining({
    handle: "alvaro-mutis", parent_category_id: "parent",
    metadata: expect.objectContaining({ directus_id: "author-id", entity_type: "author" }),
  })] } })

  jest.mocked(createProductCategoriesWorkflow)
    .mockReturnValueOnce(parent as never)
    .mockReturnValueOnce(category as never)
  const publisher = fixture([[], [], []])
  await expect(syncDirectusPublisher(publisher.container, {
    id: "publisher-id", name: "Editorial Ω",
  })).resolves.toBe("category")
  expect(category.run).toHaveBeenLastCalledWith({ input: { product_categories: [expect.objectContaining({
    parent_category_id: "parent", metadata: expect.objectContaining({ directus_id: "publisher-id", entity_type: "publisher" }),
  })] } })
})

test("Directus party synchronization updates correlated or same-handle categories without duplication", async () => {
  const update = workflow()
  jest.mocked(updateProductCategoriesWorkflow).mockReturnValue(update as never)
  const correlated = fixture([
    [{ id: "parent" }],
    [{ id: "author", metadata: { retained: true } }],
  ])
  await expect(syncDirectusAuthor(correlated.container, { id: "a", name: "Author" })).resolves.toBe("author")
  expect(update.run).toHaveBeenCalledWith({ input: {
    selector: { id: "author" }, update: expect.objectContaining({ metadata: expect.objectContaining({ retained: true }) }),
  } })

  const byHandle = fixture([
    [{ id: "parent" }],
    [],
    [{ id: "publisher", metadata: {}, parent_category: { handle: "editoriales" } }],
  ])
  await expect(syncDirectusPublisher(byHandle.container, { id: "p", name: "Publisher" })).resolves.toBe("publisher")
  expect(update.run).toHaveBeenCalledTimes(2)
})
