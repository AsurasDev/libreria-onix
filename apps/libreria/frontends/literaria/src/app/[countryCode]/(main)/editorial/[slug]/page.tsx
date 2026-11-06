import { storeName } from "@lib/store-brand"
import { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Fragment } from "react"
import BookRow from "@modules/literaria/components/BookRow"
import ImageSlot from "@modules/literaria/components/ImageSlot"
import { listAllBooks, listBooksByPublisher, getAllPublishers, getPublisher } from "@modules/literaria/lib/data"

type Props = {
  params: Promise<{ countryCode: string; slug: string }>
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { slug } = await props.params
  const p = await getPublisher(slug)
  if (!p) notFound() // the page 404s too; keep the not-found metadata
  return { title: p.name, description: p.blurb }
}

export default async function EditorialPage(props: Props) {
  const { countryCode, slug } = await props.params
  const pub = await getPublisher(slug)
  if (!pub) notFound()

  const books = await listBooksByPublisher(slug, countryCode).catch(() => [])
  const allPublishers = await getAllPublishers()
  const others = allPublishers.filter((p) => p.slug !== pub.slug)
  const allBooks = await listAllBooks(countryCode).catch(() => [])
  const titleCount = (name: string) =>
    allBooks.filter((b) => b.publisher === name).length
  const authors = new Set(books.map((b) => b.author))
  const heroBook = books[0]
  const trajectory = pub.since
    ? Math.max(0, new Date().getFullYear() - pub.since)
    : undefined

  const words = pub.name.split(" ")

  return (
    <div className="page-editorial">
      <section className="profile-hero">
        <div
          className={`profile-portrait${pub.logo ? " profile-portrait--logo" : ""}`}
          style={
            heroBook
              ? { background: heroBook.color, color: heroBook.fg }
              : undefined
          }
        >
          {pub.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={pub.logo}
              alt={`Logo de ${pub.name}`}
              className="profile-portrait__image profile-portrait__image--logo"
            />
          ) : <span>
            {pub.name}
            <br />
            {[pub.city, pub.since ? `desde ${pub.since}` : null]
              .filter(Boolean)
              .join(" · ")}
          </span>}
        </div>
        <div className="profile-hero__body">
          <div className="profile-hero__eyebrow">
            {pub.type ? <span>{pub.type}</span> : null}
            {pub.city ? <span>{pub.city}</span> : null}
            {pub.since ? <span>Desde {pub.since}</span> : null}
          </div>
          <h1>
            {words.map((w, i) =>
              i === words.length - 1 && words.length > 1 ? (
                <em key={i}>{w}</em>
              ) : (
                <Fragment key={i}>{w} </Fragment>
              )
            )}
          </h1>
          {pub.blurb ? <p className="profile-hero__bio">{pub.blurb}</p> : null}
          <div className="profile-stats">
            <div className="profile-stats__cell">
              <strong>{books.length}</strong>
              <span>Títulos en {storeName}</span>
            </div>
            <div className="profile-stats__cell">
              <strong>{authors.size}</strong>
              <span>Autores publicados</span>
            </div>
            {trajectory !== undefined ? (
              <div className="profile-stats__cell">
                <strong>{trajectory}</strong>
                <span>Años de trayectoria</span>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <section className="profile-books">
        <div className="section__label">Catálogo / 02</div>
        <h2 className="section__h reveal">
          Lo que tenemos de <em>{pub.name}</em>.
        </h2>
        {books.length > 0 ? (
          <div className="catalog">
            {books.map((b, i) => (
              <BookRow key={b.slug} book={b} index={i} />
            ))}
          </div>
        ) : (
          <p
            style={{
              fontFamily: "var(--font-serif)",
              fontStyle: "italic",
              fontSize: 22,
              color: "var(--fg-soft)",
            }}
          >
            No tenemos títulos de esta editorial en este momento.
          </p>
        )}
      </section>

      <section className="profile-other">
        <div className="section__label">
          Otras editoriales que distribuimos / 03
        </div>
        <div className="profile-other__grid">
          {others.map((p) => {
            const count = titleCount(p.name)
            return (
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
                {p.city || p.since || count > 0 ? (
                  <div className="profile-other__cell-meta">
                    {[
                      p.city,
                      p.since ? `desde ${p.since}` : null,
                      count > 0 ? `${count} título${count === 1 ? "" : "s"}` : null,
                    ].filter(Boolean).join(" · ")}
                  </div>
                ) : null}
              </Link>
            )
          })}
        </div>
      </section>
    </div>
  )
}
