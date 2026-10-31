"use client"

import { Fragment } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"

// Cada término enlaza a su categoría (MARQUEE_LINKS del bundle, shared.jsx)
const MARQUEE_LINKS: Record<string, string> = {
  "Ficción": "/coleccion/ficcion",
  "Ensayo": "/coleccion/ensayo",
  "Poesía": "/coleccion/poesia",
  "Crónica": "/coleccion/cronica",
  "Teatro": "/coleccion/teatro",
  "Traducción": "/busqueda?q=Traducci%C3%B3n",
  "Libro de artista": "/busqueda?q=Libro%20de%20artista",
  "Ediciones limitadas": "/busqueda?q=Ediciones%20limitadas",
}

type Props = { items?: string[] }

const Marquee = ({ items }: Props) => {
  const { countryCode } = useParams<{ countryCode: string }>()
  const cc = countryCode || "co"
  const list = items || Object.keys(MARQUEE_LINKS)

  const row = (hidden: boolean) => (
    <span aria-hidden={hidden ? "true" : undefined}>
      {list.map((t, i) => (
        <Fragment key={i}>
          <Link
            href={`${MARQUEE_LINKS[t] || `/busqueda?q=${encodeURIComponent(t)}`}`}
            tabIndex={hidden ? -1 : 0}
            data-cursor="Explorar"
          >
            {t}
          </Link>
          <em>·</em>
        </Fragment>
      ))}
    </span>
  )

  return (
    <div className="marquee">
      <div className="marquee__track">
        {row(false)}
        {row(true)}
        {row(true)}
      </div>
    </div>
  )
}

export default Marquee
