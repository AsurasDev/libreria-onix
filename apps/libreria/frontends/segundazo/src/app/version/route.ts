// Commit desplegado para make verify-smoke. Railway define ambas variables;
// no expone configuración ni secretos.
export const dynamic = "force-dynamic"

export function GET() {
  return Response.json(
    {
      commit: process.env.RAILWAY_GIT_COMMIT_SHA || "unknown",
      environment: process.env.RAILWAY_ENVIRONMENT_NAME || "unknown",
    },
    { headers: { "Cache-Control": "no-store" } }
  )
}
