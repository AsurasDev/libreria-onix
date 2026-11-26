import type { CardBook } from "../../lib/card"
import type { SpecialView } from "../../lib/categories"
import { NO_GROUP_PAGES, type GroupPages } from "../../lib/groups"
import type { SavedBook } from "../../lib/saved"
import GroupsView from "./GroupsView"
import SavedView from "./SavedView"
import SearchView from "./SearchView"

/** Lo que recibe cada vista del inicio: el catálogo listado y el país del carrito. */
export type HomeViewProps = {
  books: CardBook[]
  /** BookCard lo usa para añadir a la bolsa de Medusa. */
  countryCode: string
  /** Páginas de autor y de editorial que existen, para «Ver autor →» / «Ver editorial →». */
  groupPages?: GroupPages
  /** Guardados del lector (loadSavedBooks), del más reciente; null sin sesión. */
  savedBooks?: SavedBook[] | null
}

/**
 * Las vistas de la barra que no son una colección: Buscar (parte 6, #61),
 * Autores y Editoriales (parte 7, #62) y Guardados (parte 8, #63).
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
      // El catálogo deja ver al instante un ♡ marcado en el inicio.
      return <SavedView books={props.savedBooks ?? null} catalog={props.books} countryCode={props.countryCode} />
  }
}
