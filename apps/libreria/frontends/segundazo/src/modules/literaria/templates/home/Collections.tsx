import { Fragment } from "react"
import Link from "next/link"
import type { Collection } from "../../data/books"

type Props = { countryCode: string; collections: Collection[]; catalogCount: number }

const Collections = ({ countryCode: _countryCode, collections, catalogCount }: Props) => {
  const available = collections.filter((collection) => collection.count > 0)
  const visible: Collection[] = available.length ? available : [{
    slug: "todos", name: ["Todo el catálogo"], short: "Todo el catálogo", count: catalogCount,
    bg: "#3F5A4A", fg: "#F5F1E8", className: "c7",
  }]
  return (
  <section className="collections" id="colecciones">
    <div className="section__label">Colecciones / 03</div>
    <h2 className="section__h reveal">
      {available.length ? <>Formas de <em>perderte</em> aquí.</> : <>Tu próxima <em>lectura</em>.</>}
    </h2>
    <div className="collections__grid">
      {visible.map((c) => (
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
)
}

export default Collections
