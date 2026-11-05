import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { authorizedSearchWriter, normalizeSearch, voteIdentity } from "../../../lib/search-insights"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const db = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const rows = await db("search_vote").select("term").count("id as count")
    .where("created_at", ">=", db.raw("now() - interval '30 days'"))
    .groupBy("term").orderBy("count", "desc").orderBy("term", "asc").limit(40)
  res.setHeader("Cache-Control", "public, max-age=30")
  res.json({ searches: rows.map((row: { term: string; count: string | number }) => ({term:row.term,count:Number(row.count)})), window_days:30 })
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!authorizedSearchWriter(req.headers["x-search-insights-secret"])) {
    res.status(403).json({message:"Not allowed"}); return
  }
  const { term: raw, visitor } = (req.body ?? {}) as {term?:unknown;visitor?:unknown}
  const term = normalizeSearch(raw)
  if (!term || typeof visitor !== "string" || !/^[a-f0-9-]{36}$/.test(visitor)) {
    res.status(400).json({message:"Invalid search"}); return
  }
  const db = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  // Only a server-validated catalog query reaches this route. No raw IP, name,
  // email or user id is persisted; the visitor hash changes every UTC day.
  const identity = voteIdentity(visitor,term,new Date().toISOString().slice(0,10),process.env.SEARCH_INSIGHTS_SECRET!)
  const inserted = await db.transaction(async (tx) => {
    await tx.raw("select pg_advisory_xact_lock(hashtext(?))", [identity.visitor_day])
    const count = await tx("search_vote").where({visitor_day:identity.visitor_day}).count("id as count").first()
    if (Number(count!.count) >= 20) return false
    const rows = await tx("search_vote").insert({...identity,term}).onConflict("id").ignore().returning("id")
    return rows.length>0
  })
  await db("search_vote").where("created_at", "<", db.raw("now() - interval '30 days'")).delete()
  res.setHeader("Cache-Control","no-store")
  res.json({counted:inserted})
}
