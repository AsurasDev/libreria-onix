import { MedusaService } from "@medusajs/framework/utils"
import CurrencyEquivalence from "./models/currency-equivalence"

class CurrencyEquivalenceModuleService extends MedusaService({
  CurrencyEquivalence,
}) {}

export default CurrencyEquivalenceModuleService
