import { Module } from "@medusajs/framework/utils"
import CurrencyEquivalenceModuleService from "./service"

export const CURRENCY_EQUIVALENCE_MODULE = "currency_equivalence"

export default Module(CURRENCY_EQUIVALENCE_MODULE, {
  service: CurrencyEquivalenceModuleService,
})
