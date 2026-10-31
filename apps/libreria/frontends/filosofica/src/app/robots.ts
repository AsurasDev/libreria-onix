import type { MetadataRoute } from "next"
import { getSiteURL } from "@lib/util/env"
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/checkout", "/account", "/bolsa", "/api/"] },
    sitemap: `${getSiteURL().replace(/\/$/, "")}/sitemap.xml` }
}
