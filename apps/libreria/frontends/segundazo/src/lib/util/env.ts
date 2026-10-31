export const getBaseURL = () => {
  return process.env.NEXT_PUBLIC_BASE_URL || "https://localhost:8000"
}

/** Public SEO origin is independent of commerce/OAuth callback configuration. */
export const getSiteURL = () => process.env.NEXT_PUBLIC_SITE_URL || getBaseURL()
