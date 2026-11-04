import { storeName } from "@lib/store-brand"
import BookVideos from "../../components/BookVideos"
import QuoteCarousel from "./QuoteCarousel"
import CoverArtwork from "../../components/CoverArtwork"
import Link from "next/link"
import type { Book } from "../../data/books"
import { getAuthor, getPublisher } from "../../lib/data"
import { fmtCOP, slugify } from "../../lib/util"
import ImageSlot from "../../components/ImageSlot"
import SaveButton from "../../components/SaveButton"

type Props = {
  book: Book
  countryCode: string
  quotes: { id: string; content: string }[]
}

const Featured = async ({ book, countryCode: _countryCode, quotes }: Props) => {
  const authorSlug = slugify(book.author)
  const pubSlug = slugify(book.publisher)
  const [author, pub] = await Promise.all([
    authorSlug ? getAuthor(authorSlug) : undefined,
    pubSlug ? getPublisher(pubSlug) : undefined,
  ])

  return (
    <section className="featured" id={`destacado-${book.id}`}>
      <Link
        href={`/producto/${book.slug}`}
        className="featured__cover"
        style={{ background: book.color, color: book.fg }}
        data-cursor="Ver libro"
      >
        <CoverArtwork book={book}>
        <div
          className="featured__cover-foot"
          style={{ color: book.fg, opacity: 0.7 }}
        >
          {storeName}{book.year ? ` · Edición ${book.year}` : ""}
        </div>
        <div>
          <div className="featured__cover-title">{book.title}</div>
          {book.author ? (
            <div className="featured__cover-author" style={{ marginTop: 12 }}>
              {book.author}
            </div>
          ) : null}
        </div>
        <div
          className="featured__cover-foot"
          style={{
            color: book.fg,
            opacity: 0.7,
            textAlign: "right",
          }}
        >
          {book.pages > 0 ? `${book.pages} pp` : ""}
        </div>
        </CoverArtwork>
      </Link>
      <div className="reveal featured__body">
        <span className="featured__tag">Lectura del mes</span>
        <h3>
          {book.subtitle ?? book.title}
        </h3>
        <QuoteCarousel quotes={quotes} title={book.title} />
        <BookVideos productId={book.id} />
        <Link
          href={`/producto/${book.slug}`}
          className="cta"
          data-cursor="Ver detalle"
        >
          <span>Ver detalle — {fmtCOP(book.price)}</span>
          <span className="arrow">→</span>
        </Link>
        <div className="featured__save">
          {/* Only the fields the client needs cross into the client component. */}
          <SaveButton
            variant="lg"
            book={{
              id: book.id, title: book.title, author: book.author, coverUrl: book.coverUrl,
              color: book.color, fg: book.fg, origin: book.origin ?? null,
              importStage: book.importStage ?? null, interestAllowed: book.interestAllowed === true,
            }}
          />
        </div>
        <div className="featured__people">
          {authorSlug ? (
          <Link
            href={`/autor/${authorSlug}`}
            className="featured__pub"
            data-cursor="Ver autora"
          >
            <ImageSlot
              src={author?.image}
              alt={`Foto de ${book.author}`}
              shape="circle"
            />
            <span className="featured__pub-name">
              <span>Escrito por</span>
              <strong>
                {book.author}
                {author?.country ? ` · ${author.country}` : ""}
              </strong>
            </span>
            <span className="featured__pub-arrow" aria-hidden="true">→</span>
          </Link>
          ) : null}
          {pubSlug ? (
          <Link
            href={`/editorial/${pubSlug}`}
            className="featured__pub"
            data-cursor="Ver editorial"
          >
            <ImageSlot
              src={pub?.logo}
              alt={`Logo de ${book.publisher}`}
              shape="rounded"
            />
            <span className="featured__pub-name">
              <span>Publicado por</span>
              <strong>
                {book.publisher}
                {pub?.city ? ` · ${pub.city}` : ""}
              </strong>
            </span>
            <span className="featured__pub-arrow" aria-hidden="true">→</span>
          </Link>
          ) : null}
        </div>
      </div>
    </section>
  )
}

export default Featured
