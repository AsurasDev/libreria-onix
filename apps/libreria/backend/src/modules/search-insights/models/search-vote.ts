import { model } from "@medusajs/framework/utils"
export default model.define("search_vote", {
  id: model.text().primaryKey(), term: model.text(), visitor_day: model.text(),
})
