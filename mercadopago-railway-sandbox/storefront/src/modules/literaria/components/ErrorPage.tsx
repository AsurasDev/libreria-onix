"use client"

import StatusPage from "./StatusPage"

/** Client boundary body: a real failure keeps its HTTP error status (Next never turns it into a 200). */
const ErrorPage = ({
  reset,
  standalone = false,
}: {
  reset: () => void
  standalone?: boolean
}) => (
  <StatusPage
    standalone={standalone}
    eyebrow="Error"
    title="Algo salió mal"
    message="No pudimos cargar esta página. Inténtalo de nuevo; si el problema continúa, vuelve más tarde."
    action={
      <button
        type="button"
        className="bus-empty__btn bus-empty__btn--primary"
        onClick={() => reset()}
      >
        Intentar de nuevo
      </button>
    }
  />
)

export default ErrorPage
