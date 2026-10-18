import { sdk } from "@lib/config"
import { getAuthHeaders, getCacheTag, getCartId, removeCartId } from "@lib/data/cookies"
import { revalidateTag } from "next/cache"
import { NextRequest, NextResponse } from "next/server"
export async function GET(req: NextRequest) {
  const session = req.nextUrl.searchParams.get("session_id") || ""
  if (!/^payses_[a-zA-Z0-9]+$/.test(session)) return NextResponse.json({ message: "Referencia inválida." }, { status: 400 })
  try {
    const result = await sdk.client.fetch<{ status: string; order_id: string | null; cart_id: string; test_mode: boolean }>(`/store/mercadopago/sessions/${session}`, { method: "GET", headers: await getAuthHeaders(), cache: "no-store" })
    if (result.order_id) {
      for (const name of ["carts", "orders", "customer"]) {
        const tag = await getCacheTag(name)
        if (tag) revalidateTag(tag)
      }
      if (result.cart_id === await getCartId()) await removeCartId()
    }
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return NextResponse.json({ message: "No pudimos consultar este pago. Inicia sesión con la cuenta que hizo la compra." }, { status: 403 })
  }
}
