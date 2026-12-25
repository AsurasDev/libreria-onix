import { Metadata } from "next"
import StatusPage from "@modules/literaria/components/StatusPage"

export const metadata: Metadata = {
  title: "Bolsa no encontrada",
  robots: { index: false },
}

export default function NotFound() {
  return (
    <StatusPage
      eyebrow="Error 404"
      code="404"
      title="No encontramos tu bolsa"
      message="Vuelve al catálogo e inténtalo de nuevo."
    />
  )
}
