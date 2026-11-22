import { convertCurrencyAmount } from "../../../../src/modules/currency-equivalence/rates"

describe("equivalencia monetaria", () => {
  it.each([
    [14.9, 56_620],
    [16.9, 64_220],
    [13.5, 51_300],
    [18.9, 71_820],
    [15.5, 58_900],
  ])("convierte el PVP EUR %s con tasa 3800 a %s COP", (pvpEur, expectedCop) => {
    expect(convertCurrencyAmount(pvpEur, 3_800)).toBe(expectedCop)
  })

  it("redondea a pesos enteros", () => {
    expect(convertCurrencyAmount(14.999, 3_800)).toBe(56_996)
  })

  it.each([
    [0, 3_800],
    [-1, 3_800],
    [14.9, 0],
    [14.9, Number.NaN],
  ])("rechaza PVP o tasa inválidos (%s, %s)", (amount, rate) => {
    expect(() => convertCurrencyAmount(amount, rate)).toThrow(/positivo/)
  })
})
