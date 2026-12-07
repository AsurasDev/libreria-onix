"use client"

import { useMemo, useState } from "react"
import { collectionDefinition } from "@modules/literaria/data/books"
import { HOME_CONFIG, homeConfigClasses } from "../../home-config"
import type { CardBook } from "../../lib/card"
import {
  HOME_PANEL_ID, categoryTabs, collectionBooks, homeViewFor, tabId, toggleCategory,
} from "../../lib/categories"
import type { GroupPages } from "../../lib/groups"
import type { SavedBook } from "../../lib/saved"
import type { DemandCounts } from "../../lib/top10"
import { useSavedCount } from "../../lib/use-saved-count"
import HomeRows from "../HomeRows"
import CategoryBar from "./CategoryBar"
import CollectionView from "./CollectionView"
import HomeViews from "./HomeViews"

type Props = {
  books: CardBook[]
  demand: DemandCounts
  countryCode: string
  /** Páginas de autor y de editorial que existen (getAllAuthors / getAllPublishers). */
  groupPages?: GroupPages
  /** Guardados del lector (loadSavedBooks); null sin sesión. */
  savedBooks?: SavedBook[] | null
}

/**
 * Inicio de Filosófica (docs/design/filosofica/minimal.jsx, Home): barra de
 * categorías y, debajo, las filas, una colección o una de las vistas en línea.
 */
const FilosoficaHome = ({ books, demand, countryCode, groupPages, savedBooks = null }: Props) => {
  const [active, setActive] = useState<string | null>(null)
  // El número de la ficha es el de libros que muestra la vista Guardados.
  const saved = useSavedCount(savedBooks, books)
  const tabs = useMemo(() => categoryTabs(books, saved), [books, saved])
  const view = homeViewFor(active)
  const classes = ["fi", "mn", ...homeConfigClasses(HOME_CONFIG)].join(" ")

  return (
    <div id="colecciones" className={classes}>
      <h1 className="mn__sr">Filosófica — libros de filosofía</h1>
      <CategoryBar tabs={tabs} active={active} onPick={(key) => setActive((current) => toggleCategory(current, key))} />
      <div
        id={HOME_PANEL_ID}
        role="tabpanel"
        aria-labelledby={view.kind === "rows" || !active ? undefined : tabId(active)}
        aria-label={view.kind === "rows" ? "Portadas destacadas" : undefined}
      >
        {view.kind === "special" ? (
          <HomeViews view={view.view} books={books} countryCode={countryCode} groupPages={groupPages} savedBooks={savedBooks} />
        ) : view.kind === "collection" ? (
          <CollectionView
            slug={view.slug}
            title={collectionDefinition(view.slug)?.short ?? view.slug}
            books={collectionBooks(books, view.slug)}
            countryCode={countryCode}
          />
        ) : (
          <HomeRows books={books} demand={demand} countryCode={countryCode} showTop10={HOME_CONFIG.showTop10} />
        )}
      </div>
    </div>
  )
}

export default FilosoficaHome
