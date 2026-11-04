import { NextRequest, NextResponse } from "next/server"

/**
 * Retired template screens now live in the editorial ones. Applies to the clean
 * path (with or without the legacy regional prefix) so it is a single redirect.
 */
function legacyDestination(path: string, request: NextRequest) {
  const clean = path.replace(/^\/[a-z]{2}(?=\/|$)/i, "").replace(/\/+$/, "") || "/"
  if (clean !== "/store" && clean !== "/cart") return null
  // Plain URL: NextURL would keep the request's trailing slash.
  const destination = new URL(request.url)
  if (clean === "/cart") {
    destination.pathname = "/bolsa"
  } else {
    destination.pathname = "/coleccion/todos"
    // The editorial catalog has its own sorting and infinite scroll.
    destination.searchParams.delete("sortBy")
    destination.searchParams.delete("page")
  }
  return destination
}

const SMOKE_PATHS = new Set(["/health", "/version"])

/** Colombia remains the commerce region; its prefix is internal only. */
export async function middleware(request: NextRequest) {
  // Smoke endpoints answer on any host, without regional or canonical redirects.
  if (SMOKE_PATHS.has(request.nextUrl.pathname)) return NextResponse.next()
  // OAuth returns to the public origin. Move aliases there before creating a
  // host-scoped cart cookie, so Google comes back to the same bag and session.
  const site = process.env.NEXT_PUBLIC_SITE_URL
  if (site && process.env.NODE_ENV === "production") {
    const canonical = new URL(site)
    const aliases = [canonical.hostname.replace(/^www\./, ""),
      new URL(process.env.NEXT_PUBLIC_BASE_URL || site).hostname]
    if (request.nextUrl.hostname !== canonical.hostname && aliases.includes(request.nextUrl.hostname)) {
      const destination = new URL(request.nextUrl.pathname + request.nextUrl.search, canonical)
      return NextResponse.redirect(destination, 307)
    }
  }
  const path = request.nextUrl.pathname
  if (path.includes(".")) return NextResponse.next()

  const bookPath = path.match(/^(?:\/co)?\/(producto|products)\/([^/]+)\/?$/)
  if (bookPath) {
    const internal = request.nextUrl.clone()
    internal.pathname = `/co/producto/${bookPath[2]}`
    const requestHeaders = new Headers(request.headers)
    requestHeaders.set("x-legacy-book-path", path === `/producto/${bookPath[2]}` ? "0" : "1")
    const response = NextResponse.rewrite(internal, { request: { headers: requestHeaders } })
    if (!request.cookies.get("_medusa_cache_id")) {
      response.cookies.set("_medusa_cache_id", crypto.randomUUID(), {
        maxAge: 60 * 60 * 24, path: "/", sameSite: "lax",
      })
    }
    return response
  }

  const legacy = legacyDestination(path, request)
  if (legacy) return NextResponse.redirect(legacy, 308)

  // Preserve shared/bookmarked regional URLs and their query parameters.
  if (/^\/[a-z]{2}(?:\/|$)/i.test(path)) {
    const canonical = request.nextUrl.clone()
    canonical.pathname = path.replace(/^\/[a-z]{2}(?=\/|$)/i, "") || "/"
    return NextResponse.redirect(canonical, 308)
  }

  const internal = request.nextUrl.clone()
  internal.pathname = `/co${path === "/" ? "" : path}`
  const response = NextResponse.rewrite(internal)
  if (!request.cookies.get("_medusa_cache_id")) {
    response.cookies.set("_medusa_cache_id", crypto.randomUUID(), {
      maxAge: 60 * 60 * 24,
      path: "/",
      sameSite: "lax",
    })
  }
  return response
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|images|assets|png|svg|jpg|jpeg|gif|webp).*)",
  ],
}
