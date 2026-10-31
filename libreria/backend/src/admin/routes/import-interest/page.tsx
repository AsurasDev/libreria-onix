import { defineRouteConfig } from "@medusajs/admin-sdk"
import { useEffect, useState } from "react"
type Stage = "evaluacion" | "camino" | "local"
type Row = {
  product_id: string; stage: Stage | null; interested_customers: number; with_notify: number; pending_notify: number
  product: { title: string; isbn: string | null; sales_channels: Array<{ id: string; name: string }> } | null
}
const STAGES: Array<[Stage, string]> = [["evaluacion", "En evaluación"], ["camino", "En camino"], ["local", "Disponible en stock local"]]
export default function ImportInterest() {
  const [rows, setRows] = useState<Row[]>([])
  const [offset, setOffset] = useState(0)
  const [filter, setFilter] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState("")
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let active = true
    setLoading(true); setError("")
    fetch(`/admin/import-interest?offset=${offset}${filter ? `&stage=${filter}` : ""}`, { credentials: "include" })
      .then(response => { if (!response.ok) throw new Error(); return response.json() })
      .then(data => { if (active) setRows(data.rows) })
      .catch(() => { if (active) setError("No se pudo consultar el interés de importación.") })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [offset, filter, reload])
  // Saving «local» again retries the readers still waiting, e.g. after a failed send.
  async function changeStage(row: Row, stage: Stage, resend = false) {
    if (stage === row.stage && !resend) return
    if (stage === "local" && !window.confirm(`Se enviará un correo a ${row.pending_notify} lectores. ¿Marcar «${row.product?.title ?? row.product_id}» como disponible?`)) return
    setSaving(row.product_id); setError("")
    try {
      const response = await fetch(`/admin/import-interest/${encodeURIComponent(row.product_id)}/stage`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stage }),
      })
      if (!response.ok) throw new Error()
      setReload(value => value + 1)
    } catch { setError("No se pudo cambiar la etapa.") }
    finally { setSaving("") }
  }
  return <section className="bg-ui-bg-base border-ui-border-base rounded-lg border p-6 [&_td]:p-3 [&_th]:p-3 [&_button]:m-2 [&_button]:border [&_button]:p-2 [&_select]:border [&_select]:p-1">
    <h1>Interés de importación</h1>
    <p>Libros importados ordenados por lectores interesados en cada tienda. No son compras ni reservas: sirven para priorizar qué traer a stock local. Al pasar un libro a «Disponible» se avisa por correo a quienes lo pidieron.</p>
    <label>Etapa{" "}
      <select value={filter} onChange={event => { setOffset(0); setFilter(event.target.value) }}>
        <option value="">Todas</option>
        <option value="none">Sin etapa</option>
        {STAGES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    {error && <p role="alert">{error}</p>}
    {loading ? <p>Cargando…</p> : <table><thead><tr><th>Libro</th><th>ISBN</th><th>Tienda</th><th>Etapa</th><th>Lectores interesados</th><th>Con aviso</th></tr></thead><tbody>
      {rows.map(row => <tr key={row.product_id}>
        <td>{row.product?.title ?? "Fuera del catálogo"}</td>
        <td>{row.product?.isbn ?? "—"}</td>
        <td>{row.product?.sales_channels.map(channel => channel.name).join(", ") || "—"}</td>
        <td><select aria-label={`Etapa de ${row.product?.title ?? row.product_id}`} disabled={saving === row.product_id} value={row.stage ?? ""}
          onChange={event => changeStage(row, event.target.value as Stage)}>
          {!row.stage && <option value="" disabled>Sin etapa</option>}
          {STAGES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></td>
        <td>{row.interested_customers}</td>
        <td>{row.with_notify}
          {row.stage === "local" && row.pending_notify > 0 && <button disabled={saving === row.product_id}
            onClick={() => changeStage(row, "local", true)}>Reenviar avisos ({row.pending_notify})</button>}
        </td>
      </tr>)}
    </tbody></table>}
    <button disabled={loading || offset === 0} onClick={() => setOffset(Math.max(0, offset - 100))}>Anterior</button>
    <button disabled={loading || rows.length < 100} onClick={() => setOffset(offset + 100)}>Siguiente</button>
  </section>
}
export const config = defineRouteConfig({ label: "Interés de importación" })
