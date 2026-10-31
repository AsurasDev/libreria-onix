import { Module } from "@medusajs/framework/utils"
import SearchInsightsService from "./service"
export default Module("search_insights", { service: SearchInsightsService })
