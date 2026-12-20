import { storeName } from "@lib/store-brand"
import { getRelatedBooks } from "@modules/literaria/lib/related-books"
import BookVideos from "@modules/literaria/components/BookVideos"
import ImportPriceReference from "@modules/literaria/components/ImportPriceReference"
import BookDescription from "@modules/literaria/components/BookDescription"
import CoverArtwork from "@modules/literaria/components/CoverArtwork"
import { readableSubjects } from "@modules/filosofica/lib/subjects"
import { Metadata } from "next"
import { notFound, permanentRedirect } from "next/navigation"
import { headers } from "next/headers"
import { getSiteURL } from "@lib/util/env"
import Link from "next/link"
import { Fragment } from "react"
import BookRow from "@modules/literaria/components/BookRow"
import AddToCart from "@modules/literaria/templates/pdp/AddToCart"
import {
  getBookByHandle,
} from "@modules/literaria/lib/data"
import type { Book } from "@modules/literaria/data/books"
import { fmtCOP, slugify } from "@modules/literaria/lib/util"

type Props = {
  params: Promise<{ countryCode: string; slug: string }>
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { countryCode, slug } = await props.params
  const book = await getBookByHandle(slug, countryCode).catch(() => null)
  // The page 404s for a missing book; let the not-found metadata stand.
  if (!book) notFound()
  if (slug !== book.slug || (await headers()).get("x-legacy-book-path") === "1") {
    permanentRedirect(`/producto/${book.slug}`)
  }
  return {
    title: book.author ? `${book.title} · ${book.author}` : book.title,
    description: book.description,
    alternates: { canonical: `/producto/${book.slug}` },
    openGraph: { url: `/producto/${book.slug}`, title: book.title,
      ...(book.coverUrl ? { images: [book.coverUrl] } : {}) },
  }
}

const renderTitle = (title: string) => {
  const words = title.split(" ")
  return words.map((w, i) =>
    i === 1 ? (
      <em key={i}>{w} </em>
    ) : (
      <Fragment key={i}>{w} </Fragment>
    )
  )
}

const Related = async ({
  book,
  countryCode,
}: {
  book: Book
  countryCode: string
}) => {
  const list = await getRelatedBooks(book, countryCode)
  if (!list.length) return null
  return (
    <section className="section pdp__related">
      <div className="section__label">También te puede gustar / 03</div>
      <h2 className="section__h reveal">
        Si terminaste éste, <em>seguí por aquí</em>.
      </h2>
      <div className="catalog">
        {list.map((b, i) => (
          <BookRow key={b.id} book={b} index={i} />
        ))}
      </div>
    </section>
  )
}

export default async function ProductPage(props: Props) {
  const { countryCode, slug } = await props.params
  const book = await getBookByHandle(slug, countryCode).catch(() => null)
  if (!book) notFound()
  if (slug !== book.slug || (await headers()).get("x-legacy-book-path") === "1") {
    permanentRedirect(`/producto/${book.slug}`)
  }

  const authorSlug = slugify(book.author)
  const publisherSlug = slugify(book.publisher)
  // A genre is only a destination when it maps to a real collection of the catalog.
  const genreHref = book.genre && book.collection ? `/coleccion/${book.collection}` : null
  const subjects = readableSubjects(book.subjects)

  return (
    <div className="page-pdp">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
        "@context": "https://schema.org", "@type": "Book", name: book.title,
        isbn: book.isbn, url: `${getSiteURL().replace(/\/$/, "")}/producto/${book.slug}`,
        ...(book.author ? { author: { "@type": "Person", name: book.author } } : {}),
        ...(book.coverUrl ? { image: book.coverUrl } : {}),
        offers: { "@type": "Offer", price: book.price, priceCurrency: "COP",
          url: `${getSiteURL().replace(/\/$/, "")}/producto/${book.slug}`,
          itemCondition: `https://schema.org/${book.used ? "UsedCondition" : "NewCondition"}`,
          availability: `https://schema.org/${book.stock > 0 ? "InStock" : book.allowBackorder ? "BackOrder" : "OutOfStock"}` },
      }).replace(/</g, "\\u003c") }} />
      <section className="pdp">
        <div className="pdp__crumbs">
          <Link href={`/`}>Inicio</Link>
          <span>·</span>
          {genreHref ? (
            <Link href={genreHref}>{book.genre}</Link>
          ) : (
            <Link href={`/coleccion/todos`}>Catálogo</Link>
          )}
          <span>·</span>
          <span className="pdp__crumbs-current">{book.title}</span>
        </div>

        <div className="pdp__main">
          <div className="pdp__cover-wrap">
            <div
              className="cover pdp__cover"
              style={{ background: book.color, color: book.fg }}
            >
              <CoverArtwork book={book} priority>
              <div className="cover__foot" style={{ opacity: 0.7 }}>
                {storeName}{book.publisher ? ` · ${book.publisher}` : ""}
              </div>
              <div>
                <div className="cover__title pdp__cover-title">
                  {book.title}
                </div>
                {book.author ? (
                  <div className="cover__author pdp__cover-author">
                    {book.author}
                  </div>
                ) : null}
              </div>
              <div
                className="cover__foot"
                style={{ opacity: 0.7, textAlign: "right" }}
              >
                {book.pages > 0 ? `${book.pages} pp` : ""}
              </div>
              </CoverArtwork>
            </div>
            {book.used && book.imageUrls && book.imageUrls.length > 1 && (
              <div aria-label="Fotografías del ejemplar" style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 24 }}>
                {book.imageUrls.slice(1).map((url, i) => <a key={url} href={url} target="_blank" rel="noreferrer">
                  <img src={url} alt={`Fotografía ${i + 2} del ejemplar de ${book.title}`} width={100} height={140} style={{ objectFit: "contain" }} />
                </a>)}
              </div>
            )}
            <div className="pdp__cover-shadow" />
          </div>

          <div className="pdp__info">
            <div className="pdp__eyebrow">
              {[
                authorSlug ? (
                  <Link key="author" href={`/autor/${authorSlug}`}>
                    {book.author}
                  </Link>
                ) : null,
                book.country ? <span key="country">{book.country}</span> : null,
                book.year ? <span key="year">{book.year}</span> : null,
              ]
                .filter(Boolean)
                .flatMap((node, i) => (i === 0 ? [node] : [<span key={`sep-${i}`}>·</span>, node]))}
            </div>

            <h1 className="pdp__title">{renderTitle(book.title)}</h1>

            {book.subtitle && <p className="pdp__subtitle">{book.subtitle}</p>}

            {book.used && <section aria-label="Condición del ejemplar">
              <h2>Ejemplar de segunda mano</h2>
              <p style={{ whiteSpace: "pre-wrap" }}>{book.conditionDescription}</p>
              <p>Las fotografías corresponden al ejemplar que recibirás.</p>
            </section>}
            <BookDescription text={book.description} className="pdp__syn" />

            <div className="pdp__price-row">
              <div>
                {book.oldPrice && (
                  <div className="pdp__price-old">{fmtCOP(book.oldPrice)}</div>
                )}
                <div className="pdp__price">{fmtCOP(book.price)}</div>
                <ImportPriceReference book={book} />
                <div className="pdp__price-iva">
                  IVA 0% (libros) · envío gratis &gt; {fmtCOP(150000)}
                </div>
              </div>

            </div>

            <AddToCart book={book} countryCode={countryCode} />

            <div className="pdp__bullets">
              <div>
                <strong>Envío</strong> A toda Colombia · gratis desde {fmtCOP(150000)}
              </div>
              <div>
                <strong>Pago</strong> PSE, Nequi o tarjeta
              </div>
              <div>
                <strong>Devoluciones</strong> 15 días si el libro no te enamora
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="pdp__videos"><BookVideos productId={book.id} /></div>
      <section className="pdp__specs">
        <div className="section__label">Ficha técnica / 02</div>
        <dl className="specs">
          {authorSlug ? (
            <div className="specs__row">
              <dt>Autor</dt>
              <dd>
                <Link href={`/autor/${authorSlug}`}>
                  {book.author}
                </Link>
              </dd>
            </div>
          ) : null}
          {publisherSlug ? (
            <div className="specs__row">
              <dt>Editorial</dt>
              <dd>
                <Link href={`/editorial/${publisherSlug}`}>
                  {book.publisher}
                </Link>
              </dd>
            </div>
          ) : null}
          {book.year ? (
            <div className="specs__row">
              <dt>Año</dt>
              <dd>{book.year}</dd>
            </div>
          ) : null}
          {book.pages > 0 ? (
            <div className="specs__row">
              <dt>Páginas</dt>
              <dd>{book.pages}</dd>
            </div>
          ) : null}
          {book.format ? (
            <div className="specs__row">
              <dt>Formato</dt>
              <dd>{book.format}</dd>
            </div>
          ) : null}
          <div className="specs__row">
            <dt>Idioma</dt>
            <dd>{book.lang}</dd>
          </div>
          {book.isbn ? (
            <div className="specs__row">
              <dt>ISBN</dt>
              <dd className="mono">{book.isbn}</dd>
            </div>
          ) : null}
          {book.weight > 0 ? (
            <div className="specs__row">
              <dt>Peso</dt>
              <dd>{book.weight} g</dd>
            </div>
          ) : null}
          {book.country ? (
            <div className="specs__row">
              <dt>Origen</dt>
              <dd>{book.country}</dd>
            </div>
          ) : null}
          {book.genre ? (
            <div className="specs__row">
              <dt>Género</dt>
              <dd>
                {genreHref ? <Link href={genreHref}>{book.genre}</Link> : book.genre}
              </dd>
            </div>
          ) : null}
          {subjects.length > 0 ? (
            <div className="specs__row">
              <dt>Temas</dt>
              <dd className="specs__subjects">
                {subjects.map((subject) => (
                  <span key={subject}>{subject}</span>
                ))}
              </dd>
            </div>
          ) : null}
          {book.height && book.width ? (
            <div className="specs__row">
              <dt>Dimensiones</dt>
              <dd>{book.height} × {book.width} mm</dd>
            </div>
          ) : null}
          {book.edition ? (
            <div className="specs__row">
              <dt>Edición</dt>
              <dd>{book.edition}</dd>
            </div>
          ) : null}
        </dl>
      </section>

      <Related book={book} countryCode={countryCode} />
    </div>
  )
}
