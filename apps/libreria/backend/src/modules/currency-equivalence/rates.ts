import type { MedusaContainer } from "@medusajs/framework"
import { CURRENCY_EQUIVALENCE_MODULE } from "."
import type CurrencyEquivalenceModuleService from "./service"

export type CurrencyEquivalenceValue = {
  id: string
  sourceCurrency: string
  targetCurrency: string
  rate: number
  source: string
  effectiveAt: Date | string
}

function currency(value: string): string {
  const normalized = value.trim().toUpperCase()
  if (!/^[A-Z]{3}$/.test(normalized)) {
    throw new Error(`Código de moneda inválido: ${value}.`)
  }
  return normalized
}

function positive(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} debe ser un número positivo.`)
  }
  return value
}

export function convertCurrencyAmount(amount: number, rate: number): number {
  return Math.round(positive(amount, "El PVP") * positive(rate, "La tasa"))
}

export async function findCurrencyEquivalence(
  container: MedusaContainer,
  sourceCurrency: string,
  targetCurrency: string
): Promise<CurrencyEquivalenceValue | null> {
  const service = container.resolve(
    CURRENCY_EQUIVALENCE_MODULE
  ) as CurrencyEquivalenceModuleService
  const source = currency(sourceCurrency)
  const target = currency(targetCurrency)
  const rows = await service.listCurrencyEquivalences(
    { source_currency: source, target_currency: target },
    { take: 1, order: { updated_at: "DESC" } }
  )
  const row = rows[0]
  if (!row) return null
  return {
    id: row.id,
    sourceCurrency: row.source_currency,
    targetCurrency: row.target_currency,
    rate: positive(Number(row.rate), "La tasa almacenada"),
    source: row.source,
    effectiveAt: row.effective_at,
  }
}

export async function ensureCurrencyEquivalence(
  container: MedusaContainer,
  input: {
    sourceCurrency: string
    targetCurrency: string
    rate: number
    source?: string
    effectiveAt?: Date
  }
): Promise<CurrencyEquivalenceValue> {
  const service = container.resolve(
    CURRENCY_EQUIVALENCE_MODULE
  ) as CurrencyEquivalenceModuleService
  const sourceCurrency = currency(input.sourceCurrency)
  const targetCurrency = currency(input.targetCurrency)
  const existing = await findCurrencyEquivalence(
    container,
    sourceCurrency,
    targetCurrency
  )
  if (!existing) {
    await service.createCurrencyEquivalences({
      source_currency: sourceCurrency,
      target_currency: targetCurrency,
      rate: positive(input.rate, "La tasa"),
      source: input.source ?? "manual",
      effective_at: input.effectiveAt ?? new Date(),
    })
  }
  return (await findCurrencyEquivalence(
    container,
    sourceCurrency,
    targetCurrency
  ))!
}
