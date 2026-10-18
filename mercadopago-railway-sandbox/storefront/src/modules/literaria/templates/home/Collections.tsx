import { Fragment } from "react"
import Link from "next/link"
import type { Collection } from "../../data/books"

type Props = { countryCode: string; collections: Collection[] }

const Collections = ({ countryCode, collections }: Props) => collections.length > 0 ? (
  <section className="collections" id="colecciones">
    <div className="section__label">Colecciones / 03</div>
    <h2 className="section__h reveal">
      {collections.length === 8 ? "Ocho formas de " : "Formas de "}
      <em>perderte</em> aquí.
    </h2>
    <div className="collections__grid">
      {collections.map((c, i) => (
        <Link
          key={c.slug}
          href={`/coleccion/${c.slug}`}
          className={`collection ${c.className}`}
          style={{ background: c.bg, color: c.fg }}
          data-cursor="Explorar"
        >
          <div className="collection__name">
            {c.name.map((part, j) =>
              j % 2 === 1 ? (
                <em key={j}>{part}</em>
              ) : (
                <Fragment key={j}>{part}</Fragment>
              )
            )}
          </div>
          <div className="collection__count">
            {c.count === 0
              ? "Sin títulos por ahora"
              : `${c.count} ${c.count === 1 ? "título" : "títulos"}`}
          </div>
          <div className="collection__arrow">→</div>
        </Link>
      ))}
    </div>
  </section>
) : null

export default Collections
