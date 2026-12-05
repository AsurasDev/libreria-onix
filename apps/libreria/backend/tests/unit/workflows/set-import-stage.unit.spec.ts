import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { createStep } from "@medusajs/framework/workflows-sdk"
import { WISHLIST_MODULE } from "../../../src/modules/wishlist"
import "../../../src/workflows/set-import-stage"

jest.mock("@medusajs/framework/workflows-sdk", () => ({
  createStep: jest.fn(() => jest.fn()),
  StepResponse: function (value: unknown) { return value },
  createWorkflow: jest.fn((_name: string, builder: unknown) => builder),
  WorkflowResponse: function (value: unknown) { return value },
  transform: jest.fn((_value: unknown, mapper: unknown) => mapper),
}))
jest.mock("@medusajs/medusa/core-flows", () => ({ emitEventStep: jest.fn() }))

function mockUpsert(input: unknown, context: unknown) {
  const handler = jest.mocked(createStep).mock.calls[0][1] as (value: unknown, scope: unknown) => Promise<unknown>
  return handler(input, context)
}

function fixture(product: unknown, service: Record<string, jest.Mock>) {
  const query = { graph: jest.fn().mockResolvedValue({ data: product ? [product] : [] }) }
  const container = { resolve: jest.fn((key: string) => key === ContainerRegistrationKeys.QUERY ? query :
    key === WISHLIST_MODULE ? service : undefined) }
  return { container, query }
}

test("rejects missing and non-imported products before touching wishlist state", async () => {
  const service = { listBookImportStages: jest.fn() }
  await expect(mockUpsert({ product_id: "missing", stage: "camino" }, fixture(null, service))).rejects.toThrow("Libro no encontrado")
  await expect(mockUpsert({ product_id: "local", stage: "camino" },
    fixture({ id: "local", metadata: { erpnext_supply_origin: "local" } }, service))).rejects.toThrow("Solo los libros importados")
  expect(service.listBookImportStages).not.toHaveBeenCalled()
})

test("creates the first stage with a null editor and updates an existing stage", async () => {
  const service = {
    listBookImportStages: jest.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "stage" }]),
    createBookImportStages: jest.fn().mockResolvedValue({ id: "created", product_id: "book", stage: "camino" }),
    updateBookImportStages: jest.fn().mockResolvedValue({ id: "stage", product_id: "book", stage: "local" }),
  }
  const context = fixture({ id: "book", metadata: { erpnext_supply_origin: "import" } }, service)
  await expect(mockUpsert({ product_id: "book", stage: "camino" }, context)).resolves.toMatchObject({ id: "created" })
  expect(service.createBookImportStages).toHaveBeenCalledWith({ product_id: "book", stage: "camino", updated_by: null })
  await expect(mockUpsert({ product_id: "book", stage: "local", updated_by: "admin" }, context)).resolves.toMatchObject({ id: "stage" })
  expect(service.updateBookImportStages).toHaveBeenCalledWith({ id: "stage", stage: "local", updated_by: "admin" })
})

test("recovers a concurrent first insert and rethrows when the winner is still absent", async () => {
  const collision = new Error("unique")
  const service = {
    listBookImportStages: jest.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "winner" }]),
    createBookImportStages: jest.fn().mockRejectedValue(collision),
    updateBookImportStages: jest.fn().mockResolvedValue({ id: "winner", product_id: "book", stage: "local" }),
  }
  const product = { id: "book", metadata: { erpnext_supply_origin: "import" } }
  await expect(mockUpsert({ product_id: "book", stage: "local" }, fixture(product, service))).resolves.toMatchObject({ id: "winner" })
  const lost = { ...service, listBookImportStages: jest.fn().mockResolvedValue([]) }
  await expect(mockUpsert({ product_id: "book", stage: "local" }, fixture(product, lost))).rejects.toThrow("unique")
})
