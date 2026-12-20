import { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import BookRow from "@modules/literaria/components/BookRow"
import ImageSlot from "@modules/literaria/components/ImageSlot"
import { splitBio } from "@modules/filosofica/lib/short-bio"
import {
  listAllBooks,
  listBooksByAuthor,
  getAllAuthors,
  getAuthor,
} from "@modules/literaria/lib/data"

type Props = {
  params: Promise<{ countryCode: string; slug: string }>
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { slug } = await props.params
  const a = await getAuthor(slug)
  if (!a) notFound() // the page 404s too; keep the not-found metadata
  return { title: a.name, description: a.bio }
}

export default async function AuthorPage(props: Props) {
  const { countryCode, slug } = await props.params
  const author = await getAuthor(slug)
  if (!author) notFound()

  const books = await listBooksByAuthor(slug, countryCode).catch(() => [])
  const allAuthors = await getAllAuthors()
  const others = allAuthors.filter((a) => a.slug !== author.slug).slice(0, 8)
  const allBooks = await listAllBooks(countryCode).catch(() => [])
  const titleCount = (name: string) =>
    allBooks.filter((b) => b.author === name).length

  const bio = splitBio(author.bio ?? "")
  const [firstName, ...restParts] = author.name.split(" ")
  const restName = restParts.join(" ")
  const life = [
    author.country,
    author.born
      ? `${author.born}${author.died ? `–${author.died}` : ""}`
      : undefined,
  ].filter(Boolean).join(" · ")

  return (
    <div className="page-autor">
      <section className="profile-hero">
        <div className={`profile-portrait${author.image ? " profile-portrait--image" : ""}`}>
          {author.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={author.image}
              alt={`Foto de ${author.name}`}
              className="profile-portrait__image"
            />
          ) : <span>
            {author.name}
            <br />
            {life}
          </span>}
        </div>
        <div className="profile-hero__body">
          <div className="profile-hero__eyebrow">
            <span>Autor</span>
            {author.country ? <span>{author.country}</span> : null}
            {author.born ? (
              <span>
                {author.born}
                {author.died ? ` — ${author.died}` : ""}
              </span>
            ) : null}
          </div>
          <h1>
            {firstName} <em>{restName}</em>
          </h1>
          {bio.lead ? <p className="profile-hero__bio">{bio.lead}</p> : null}
          {bio.rest ? (
            <details className="profile-hero__more">
              <summary>Leer biografía completa</summary>
              <p className="profile-hero__bio">{bio.rest}</p>
            </details>
          ) : null}
          <div className="profile-stats">
            <div className="profile-stats__cell">
              <strong>{books.length}</strong>
              <span>Títulos en catálogo</span>
            </div>
            <div className="profile-stats__cell">
              <strong>
                {books.reduce((s, b) => s + b.pages, 0) > 0
                  ? books.reduce((s, b) => s + b.pages, 0)
                  : "—"}
              </strong>
              <span>Páginas en total</span>
            </div>
            <div className="profile-stats__cell">
              <strong>
                {new Set(books.map((b) => b.publisher)).size}
              </strong>
              <span>Editoriales</span>
            </div>
          </div>
        </div>
      </section>

      <section className="profile-books">
        <div className="section__label">Obras / 02</div>
        <h2 className="section__h reveal">
          Lo que tenemos de <em>{firstName}</em>.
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
            No tenemos títulos de este autor en este momento.
          </p>
        )}
      </section>

      <section className="profile-other">
        <div className="section__label">
          Otros autores que vale la pena leer / 03
        </div>
        <div className="profile-other__grid">
          {others.map((a) => {
            const count = titleCount(a.name)
            return (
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
                  {[a.country, a.born ? `${a.born}${a.died ? `–${a.died}` : ""}` : null]
                    .filter(Boolean)
                    .join(" · ")}
                  {count > 0 ? ` · ${count} título${count === 1 ? "" : "s"}` : ""}
                </div>
              </Link>
            )
          })}
        </div>
      </section>
    </div>
  )
}
