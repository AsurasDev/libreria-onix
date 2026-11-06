import { model } from "@medusajs/framework/utils"

const CurrencyEquivalence = model
  .define("currency_equivalence", {
    id: model.id().primaryKey(),
    source_currency: model.text(),
    target_currency: model.text(),
    rate: model.bigNumber(),
    source: model.text().default("manual"),
    effective_at: model.dateTime(),
  })
  .indexes([
    {
      name: "IDX_currency_equivalence_pair_unique",
      on: ["source_currency", "target_currency"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ])

export default CurrencyEquivalence
