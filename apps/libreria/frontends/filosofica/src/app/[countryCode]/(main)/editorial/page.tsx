import { Metadata } from "next"
import Link from "next/link"
import ImageSlot from "@modules/literaria/components/ImageSlot"
import { getAllPublishers } from "@modules/literaria/lib/data"

export const metadata: Metadata = {
  title: "Editoriales",
  description: "Todas las editoriales disponibles en nuestro catálogo.",
}

type Props = {
  params: Promise<{ countryCode: string }>
}

export default async function PublishersPage(props: Props) {
  const { countryCode: _countryCode } = await props.params
  const publishers = await getAllPublishers()
  const sorted = [...publishers].sort((a, b) => a.name.localeCompare(b.name, "es"))

  return (
    <div className="page-editoriales">
      <section className="editoriales-hero">
        <div className="section__label">Editoriales / 00</div>
        <h1 className="section__h">
          Quiénes <em>publican</em>.
        </h1>
        <p className="editoriales-hero__count">
          {sorted.length} editoriales en catálogo
        </p>
      </section>
      <div className="profile-other__grid">
        {sorted.map((p) => (
          <Link
            key={p.slug}
            href={`/editorial/${p.slug}`}
            className="profile-other__cell"
            data-cursor={p.name}
          >
            <ImageSlot
              src={p.logo}
              alt={`Logo de ${p.name}`}
              shape="rounded"
              className="profile-other__cell-logo"
            />
            <div className="profile-other__cell-name">{p.name}</div>
            {p.type ? <div className="profile-other__cell-type">{p.type}</div> : null}
            {p.city || p.since ? (
              <div className="profile-other__cell-meta">
                {[p.city, p.since ? `desde ${p.since}` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            ) : null}
          </Link>
        ))}
      </div>
    </div>
  )
}
