import { Metadata } from "next"
import StatusPage from "@modules/literaria/components/StatusPage"

// The root layout's title template already appends "· Literaria".
export const metadata: Metadata = {
  title: "Página no encontrada",
  description: "Esta página no existe.",
  robots: { index: false },
}

export default function NotFound() {
  return (
    <StatusPage
      standalone
      eyebrow="Error 404"
      code="404"
      title="Página no encontrada"
      message="La página que buscas no existe o fue movida. Puedes recorrer el catálogo o buscar el libro que tenías en mente."
    />
  )
}
