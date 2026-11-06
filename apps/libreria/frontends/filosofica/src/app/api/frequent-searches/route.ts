import { getSiteURL, getBaseURL } from "@lib/util/env"
import { cookies } from "next/headers"
import { randomUUID } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { listProducts } from "@lib/data/products"
import { productToBook } from "@modules/literaria/lib/book-adapter"
import { catalogSearchTerms, eligibleSearch, searchSuggestions } from "@modules/literaria/lib/frequent-searches"
const backend = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL
const headers = {"Content-Type":"application/json","x-publishable-api-key":process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || ""}
async function publicBooks() {
  const {response}=await listProducts({countryCode:"co",fetchAll:true,anonymous:true})
  return response.products.map(productToBook)
}
export async function GET() {
  try {
    const [books,ranked]=await Promise.all([publicBooks(),fetch(`${backend}/store/frequent-searches`,{
      headers,cache:"no-store",signal:AbortSignal.timeout(4000),
    }).then(async r=>r.ok ? (await r.json()).searches : []).catch(()=>[])])
    return NextResponse.json(searchSuggestions(books,ranked),{headers:{"Cache-Control":"public, max-age=30"}})
  } catch { return NextResponse.json({terms:[],source:"suggested"},{status:503}) }
}
export async function POST(request: NextRequest) {
  // Server rendering and prefetch never count: only this client event writes.
  const origin=request.headers.get("origin")
  if(!origin || ![new URL(getSiteURL()).origin,new URL(getBaseURL()).origin].includes(origin)) return new NextResponse(null,{status:403})
  if(Number(request.headers.get("content-length") || 0)>1024) return new NextResponse(null,{status:413})
  try {
    const raw=await request.text()
    if(raw.length>1024) return new NextResponse(null,{status:413})
    const {q}=JSON.parse(raw)
    const term=eligibleSearch(q,catalogSearchTerms(await publicBooks()))
    if(!term) return NextResponse.json({counted:false})
    const jar=await cookies()
    const stored=jar.get("_literaria_search_visitor")?.value
    const visitor=stored && /^[a-f0-9-]{36}$/.test(stored) ? stored : randomUUID()
    const response=await fetch(`${backend}/store/frequent-searches`,{method:"POST",cache:"no-store",
      headers:{...headers,"x-search-insights-secret":process.env.SEARCH_INSIGHTS_SECRET || ""},
      body:JSON.stringify({term,visitor}),signal:AbortSignal.timeout(5000)})
    if(!response.ok) return NextResponse.json({counted:false},{status:503})
    const result=NextResponse.json(await response.json(),{headers:{"Cache-Control":"no-store"}})
    result.cookies.set("_literaria_search_visitor",visitor,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",maxAge:86400*30,path:"/"})
    return result
  } catch { return NextResponse.json({counted:false},{status:503}) }
}
