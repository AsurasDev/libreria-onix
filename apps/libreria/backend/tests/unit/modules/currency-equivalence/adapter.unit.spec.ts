import type { MedusaContainer } from "@medusajs/framework"
import { ensureCurrencyEquivalence, findCurrencyEquivalence } from "../../../../src/modules/currency-equivalence/rates"

function fixture() {
  const service = { listCurrencyEquivalences: jest.fn(), createCurrencyEquivalences: jest.fn() }
  const container = { resolve: jest.fn().mockReturnValue(service) } as unknown as MedusaContainer
  return { service, container }
}

test("currency lookup normalizes codes and reads the most recent stored rate", async () => {
  const { service, container } = fixture()
  service.listCurrencyEquivalences.mockResolvedValue([{ id: "rate", source_currency: "EUR", target_currency: "COP", rate: "4500.12", source: "fixture", effective_at: "2026-01-01" }])
  await expect(findCurrencyEquivalence(container, " eur ", "cop")).resolves.toEqual({ id: "rate", sourceCurrency: "EUR", targetCurrency: "COP", rate: 4500.12, source: "fixture", effectiveAt: "2026-01-01" })
  expect(service.listCurrencyEquivalences).toHaveBeenCalledWith({ source_currency: "EUR", target_currency: "COP" }, { take: 1, order: { updated_at: "DESC" } })
  service.listCurrencyEquivalences.mockResolvedValue([])
  await expect(findCurrencyEquivalence(container, "EUR", "COP")).resolves.toBeNull()
  await expect(findCurrencyEquivalence(container, "EURO", "COP")).rejects.toThrow("Código")
})

test("invalid stored rates are rejected rather than becoming zero prices", async () => {
  const { service, container } = fixture()
  for (const rate of [0, -1, "NaN", "Infinity"]) {
    service.listCurrencyEquivalences.mockResolvedValue([{ rate }])
    await expect(findCurrencyEquivalence(container, "EUR", "COP")).rejects.toThrow("positiv")
  }
})

test("ensure creates one explicitly sourced rate and preserves an existing equivalence", async () => {
  const { service, container } = fixture()
  let rows: unknown[] = []
  service.listCurrencyEquivalences.mockImplementation(async () => rows)
  service.createCurrencyEquivalences.mockImplementation(async input => { rows = [{ id: "new", ...input }] })
  const effectiveAt = new Date("2026-01-01")
  const input = { sourceCurrency: "eur", targetCurrency: "cop", rate: 4500, source: "bootstrap", effectiveAt }
  expect((await ensureCurrencyEquivalence(container, input)).rate).toBe(4500)
  expect(service.createCurrencyEquivalences).toHaveBeenCalledWith({ source_currency: "EUR", target_currency: "COP", rate: 4500, source: "bootstrap", effective_at: effectiveAt })
  await ensureCurrencyEquivalence(container, { ...input, rate: 5000 })
  expect(service.createCurrencyEquivalences).toHaveBeenCalledTimes(1)
  rows = []
  await ensureCurrencyEquivalence(container, { sourceCurrency: "EUR", targetCurrency: "COP", rate: 4000 })
  expect(service.createCurrencyEquivalences.mock.calls[service.createCurrencyEquivalences.mock.calls.length - 1][0].source).toBe("manual")
})
