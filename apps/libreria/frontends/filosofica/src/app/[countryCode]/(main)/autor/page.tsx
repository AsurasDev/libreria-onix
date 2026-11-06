import { Metadata } from "next"
import Link from "next/link"
import ImageSlot from "@modules/literaria/components/ImageSlot"
import { getAllAuthors } from "@modules/literaria/lib/data"

export const metadata: Metadata = {
  title: "Autores",
  description: "Todos los autores disponibles en nuestro catálogo.",
}

type Props = {
  params: Promise<{ countryCode: string }>
}

export default async function AuthorsPage(props: Props) {
  const { countryCode: _countryCode } = await props.params
  const authors = await getAllAuthors()
  const sorted = [...authors].sort((a, b) => a.name.localeCompare(b.name, "es"))

  return (
    <div className="page-autores">
      <section className="autores-hero">
        <div className="section__label">Autores / 00</div>
        <h1 className="section__h">
          Quiénes <em>escriben</em>.
        </h1>
        <p className="autores-hero__count">
          {sorted.length} autores en catálogo
        </p>
      </section>
      <div className="profile-other__grid">
        {sorted.map((a) => (
          <Link
            key={a.slug}
            href={`/autor/${a.slug}`}
            className="profile-other__cell"
            data-cursor={a.name}
          >
            <ImageSlot
              src={a.image}
              alt={`Foto de ${a.name}`}
              shape="circle"
              className="profile-other__cell-photo"
            />
            <div className="profile-other__cell-name">{a.name}</div>
            <div className="profile-other__cell-meta">
              {[a.country, a.born].filter(Boolean).join(" · ")}
              {a.died ? `–${a.died}` : ""}
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
