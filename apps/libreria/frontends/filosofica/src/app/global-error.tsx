"use client"

import { storeName } from "@lib/store-brand"

// Last resort when the root layout itself fails: it replaces the layout, so it brings its own <html>.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="es">
      <head>
        <title>Algo salió mal · {storeName}</title>
      </head>
      <body style={{ margin: 0, background: "#0F0F10", color: "#F5F1E8", fontFamily: "Georgia, serif" }}>
        <main style={{ padding: "12vh 6vw", display: "grid", gap: 20, justifyItems: "start" }}>
          <p style={{ fontFamily: "ui-monospace, monospace", fontSize: 12, letterSpacing: "0.1em", textTransform: "uppercase", margin: 0 }}>
            {storeName}
          </p>
          <h1 style={{ fontSize: "clamp(40px, 8vw, 96px)", margin: 0, fontStyle: "italic", fontWeight: 400 }}>
            Algo salió mal<span style={{ color: "#E0563A" }}>.</span>
          </h1>
          <p style={{ maxWidth: "60ch", margin: 0 }}>
            No pudimos cargar la librería. Inténtalo de nuevo; si el problema continúa, vuelve más tarde.
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <button type="button" onClick={() => reset()} style={{ font: "12px ui-monospace, monospace", textTransform: "uppercase", letterSpacing: "0.12em", padding: "14px 22px", background: "#E0563A", color: "#0F0F10", border: 0 }}>
              Intentar de nuevo
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- global-error sustituye al layout raíz tras un fallo fatal; la recarga completa con un enlace nativo es la recuperación prevista. */}
            <a href="/coleccion/todos" style={{ font: "12px ui-monospace, monospace", textTransform: "uppercase", letterSpacing: "0.12em", padding: "14px 22px", border: "1px solid #F5F1E8", color: "#F5F1E8", textDecoration: "none" }}>
              Ver el catálogo
            </a>
          </div>
        </main>
      </body>
    </html>
  )
}
