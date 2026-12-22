import { Metadata } from "next"
import StatusPage from "@modules/literaria/components/StatusPage"

export const metadata: Metadata = {
  title: "Página no encontrada",
  robots: { index: false },
}

export default function NotFound() {
  return (
    <StatusPage
      eyebrow="Error 404"
      code="404"
      title="Página no encontrada"
      message="No encontramos esta página del pedido. Revisa tu bolsa o vuelve al catálogo."
    />
  )
}
