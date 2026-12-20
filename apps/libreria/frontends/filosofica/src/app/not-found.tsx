import { Metadata } from "next"
import StatusPage from "@modules/literaria/components/StatusPage"

// The root layout's title template already appends "· Filosófica".
export const metadata: Metadata = {
  title: "Página no encontrada",
  description: "Esta página no existe.",
  robots: { index: false },
}

export default function NotFound() {
  return (
    <StatusPage
      standalone
      eyebrow="404"
      title={<>Esta página <em>no</em> existe</>}
      message="Puede que la URL esté mal escrita, que el libro haya sido descatalogado o que simplemente nunca estuvo aquí."
    />
  )
}
