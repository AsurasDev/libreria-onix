import type { CardBook } from "../../lib/card"
import type { SpecialView } from "../../lib/categories"
import SearchView from "./SearchView"

/** Lo que recibe cada vista del inicio: el catálogo listado y el país del carrito. */
export type HomeViewProps = {
  books: CardBook[]
  /** BookCard lo usa para añadir a la bolsa de Medusa. */
  countryCode: string
}

/** Marcador mínimo hasta que la parte correspondiente sustituya su rama. */
const Pending = ({ label }: { label: string }) => (
  <section className="mn-grid mn-pending" aria-label={label}>
    <div className="vt-row__head">
      <h2 className="mn-row__title">{label}</h2>
    </div>
  </section>
)

/**
 * Las vistas de la barra que no son una colección. Cada parte de la épica #55
 * sustituye solo su rama: Buscar (parte 6, #61), Autores y Editoriales
 * (parte 7, #62) y Guardados (parte 8, #63).
 */
export default function HomeViews(props: HomeViewProps & { view: SpecialView }) {
  switch (props.view) {
    case "buscar":
      return <SearchView books={props.books} countryCode={props.countryCode} />
    case "autores":
      return <Pending label="Autores" />
    case "editoriales":
      return <Pending label="Editoriales" />
    case "guardados":
      return <Pending label="Mis guardados" />
  }
}
