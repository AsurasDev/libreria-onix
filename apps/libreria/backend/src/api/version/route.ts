import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

/**
 * Commit desplegado para make verify-smoke. Railway define ambas variables;
 * no expone configuración ni secretos. Medusa ya sirve GET /health.
 */
export function versionBody() {
  return {
    commit: process.env.RAILWAY_GIT_COMMIT_SHA || "unknown",
    environment: process.env.RAILWAY_ENVIRONMENT_NAME || "unknown",
  }
}

export const GET = (_req: MedusaRequest, res: MedusaResponse) => {
  res.setHeader("Cache-Control", "no-store")
  res.json(versionBody())
}
