import type { CardBook } from "../../lib/card"
import type { SpecialView } from "../../lib/categories"
import { NO_GROUP_PAGES, type GroupPages } from "../../lib/groups"
import GroupsView from "./GroupsView"
import SearchView from "./SearchView"

/** Lo que recibe cada vista del inicio: el catálogo listado y el país del carrito. */
export type HomeViewProps = {
  books: CardBook[]
  /** BookCard lo usa para añadir a la bolsa de Medusa. */
  countryCode: string
  /** Páginas de autor y de editorial que existen, para «Ver autor →» / «Ver editorial →». */
  groupPages?: GroupPages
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
    case "editoriales": {
      const pages = props.groupPages ?? NO_GROUP_PAGES
      return (
        <GroupsView
          key={props.view}
          kind={props.view}
          books={props.books}
          pages={pages[props.view]}
          countryCode={props.countryCode}
        />
      )
    }
    case "guardados":
      return <Pending label="Mis guardados" />
  }
}
