import { createHmac, timingSafeEqual } from "node:crypto"
export function normalizeSearch(value: unknown): string {
  if (typeof value !== "string" || value.length > 120) return ""
  const term = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ")
  return term.length >= 3 && term.length <= 100 ? term : ""
}
export function authorizedSearchWriter(value: unknown, secret = process.env.SEARCH_INSIGHTS_SECRET): boolean {
  if (!secret || typeof value !== "string") return false
  const a=Buffer.from(value), b=Buffer.from(secret)
  return a.length===b.length && timingSafeEqual(a,b)
}
export function voteIdentity(visitor: string, term: string, day: string, secret: string) {
  const hash=(value:string)=>createHmac("sha256",secret).update(value).digest("hex")
  const visitorDay=hash(`${day}:${visitor}`)
  return {id:hash(`${visitorDay}:${term}`),visitor_day:visitorDay}
}
