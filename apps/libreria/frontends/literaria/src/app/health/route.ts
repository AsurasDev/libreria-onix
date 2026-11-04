// Comprobación de vida para make verify-smoke; no consulta dependencias.
export const dynamic = "force-dynamic"

export function GET() {
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } })
}
