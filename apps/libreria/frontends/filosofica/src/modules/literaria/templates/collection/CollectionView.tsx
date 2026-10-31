"use client"

import { storeName } from "@lib/store-brand"

import CoverArtwork from "../../components/CoverArtwork"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"
import BookRow from "../../components/BookRow"
import type { Book, Collection } from "../../data/books"
import { fmtCOP, padNum } from "../../lib/util"
import { WISHLIST_MODEL } from "@lib/wishlist-config"
import { toWishBook } from "../../lib/wishlist-store"
import SaveButton from "../../components/SaveButton"
import InterestButton from "../../components/InterestButton"

const PAGE_SIZE = 8

type Sort =
  | "curated"
  | "price-asc"
  | "price-desc"
  | "year-asc"
  | "year-desc"
  | "title"

type View = "grid" | "list"

const ALL = "Todos"

type Filters = { genre: string; publisher: string; format: string }

const NO_FILTERS: Filters = { genre: ALL, publisher: ALL, format: ALL }

type Props = {
  collection: Collection
  collectionIndex: number
  books: Book[]
  authorCount: number
  publisherCount: number
  blurb: string
  /** Catálogo completo (slug "todos"): muestra la barra de filtros */
  isCatalog?: boolean
}

const Card = ({ book, index }: { book: Book; index: number }) => {
  const { countryCode } = useParams<{ countryCode: string }>()
  const cc = countryCode || "co"
  const wish = toWishBook(book)
  // <article> + stretched link: the heart is a sibling button, never inside the <a>.
  return (
    <article className="card">
      <div
        className="card__cover"
        style={{ background: book.color, color: book.fg }}
      >
        <CoverArtwork book={book} priority={index === 0}>
        <div className="card__cover-foot">
          {storeName}{book.publisher ? ` · ${book.publisher}` : ""}
        </div>
        <div>
          <div>{book.title}</div>
          {book.author ? <div className="card__cover-author">{book.author}</div> : null}
        </div>
        <div
          className="card__cover-foot"
          style={{ textAlign: "right" }}
        >
          № {padNum(index + 1)}{book.year ? ` · ${book.year}` : ""}
        </div>
        </CoverArtwork>
      </div>
      <Link
        href={`/producto/${book.slug}`}
        className="card__title card__link"
        data-cursor="Ver libro"
      >
        {book.title}
      </Link>
      <div className="card__meta">
        <span>{book.author}</span>
        <span>{fmtCOP(book.price)}</span>
      </div>
      <SaveButton book={wish} variant="card" />
      {WISHLIST_MODEL === "A" && <InterestButton book={wish} variant="card" />}
    </article>
  )
}

const FilterBar = ({
  filters,
  setFilters,
  allBooks,
  resultCount,
}: {
  filters: Filters
  setFilters: (f: Filters) => void
  allBooks: Book[]
  resultCount: number
}) => {
  // Unknown (empty) values are never offered as filters.
  const known = (pick: (b: Book) => string) =>
    Array.from(new Set(allBooks.map(pick).filter(Boolean)))
  const genres = [ALL, ...known((b) => b.genre)]
  const publishers = [ALL, ...known((b) => b.publisher)].sort((a, b) =>
    a === ALL ? -1 : b === ALL ? 1 : a.localeCompare(b)
  )
  const formats = [ALL, ...known((b) => b.format)]
  const set = (k: keyof Filters) => (v: string) =>
    setFilters({ ...filters, [k]: v })
  const active =
    filters.genre !== ALL || filters.publisher !== ALL || filters.format !== ALL

  return (
    <div className="col-filters">
      {genres.length > 1 && (
      <div className="col-filters__row">
        <span className="col-filters__label">Género</span>
        <div className="col-filters__chips">
          {genres.map((g) => (
            <button
              key={g}
              type="button"
              className={filters.genre === g ? "is-active" : ""}
              onClick={() => set("genre")(g)}
              data-cursor={g}
            >
              {g}
            </button>
          ))}
        </div>
      </div>
      )}
      <div className="col-filters__row">
        {publishers.length > 1 && (<>
        <span className="col-filters__label">Editorial</span>
        <select
          value={filters.publisher}
          onChange={(e) => set("publisher")(e.target.value)}
          aria-label="Filtrar por editorial"
          data-cursor="Editorial"
        >
          {publishers.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select></>)}
        {formats.length > 1 && (<>
        <span className="col-filters__label">Formato</span>
        <select
          value={filters.format}
          onChange={(e) => set("format")(e.target.value)}
          aria-label="Filtrar por formato"
          data-cursor="Formato"
        >
          {formats.map((f) => (
            <option key={f} value={f}>{f}</option>
          ))}
        </select></>)}
        {active && (
          <button
            type="button"
            className="col-filters__clear"
            onClick={() => setFilters(NO_FILTERS)}
            data-cursor="Limpiar"
          >
            Limpiar filtros ×
          </button>
        )}
        <span className="col-filters__count">
          {resultCount} resultado{resultCount === 1 ? "" : "s"}
        </span>
      </div>
    </div>
  )
}

const CollectionView = ({
  collection,
  collectionIndex,
  books,
  authorCount,
  publisherCount,
  blurb,
  isCatalog = false,
}: Props) => {
  const [sort, setSort] = useState<Sort>("curated")
  const [view, setView] = useState<View>("grid")
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const sentinelRef = useRef<HTMLDivElement>(null)

  const filtered = useMemo(() => {
    if (!isCatalog) return books
    return books.filter(
      (b) =>
        (filters.genre === ALL || b.genre === filters.genre) &&
        (filters.publisher === ALL || b.publisher === filters.publisher) &&
        (filters.format === ALL || b.format === filters.format)
    )
  }, [books, filters, isCatalog])

  const sorted = useMemo(() => {
    const arr = [...filtered]
    switch (sort) {
      case "price-asc":
        return arr.sort((a, b) => a.price - b.price)
      case "price-desc":
        return arr.sort((a, b) => b.price - a.price)
      case "year-asc":
        return arr.sort((a, b) => a.year - b.year)
      case "year-desc":
        return arr.sort((a, b) => b.year - a.year)
      case "title":
        return arr.sort((a, b) => a.title.localeCompare(b.title))
      default:
        return arr
    }
  }, [filtered, sort])

  // Scroll infinito: el sentinel carga más títulos al entrar en viewport
  const visible = sorted.slice(0, limit)
  const hasMore = limit < sorted.length

  useEffect(() => {
    setLimit(PAGE_SIZE)
  }, [sort, filters.genre, filters.publisher, filters.format])

  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !hasMore) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setLimit((l) => Math.min(l + PAGE_SIZE, sorted.length))
        }
      },
      { rootMargin: "600px 0px" }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, sorted.length])

  const titleWords = collection.short.split(" ")

  return (
    <div className="page-coleccion">
      <section className="col-hero">
        <div>
          <div className="col-hero__eyebrow">
            {isCatalog
              ? "Catálogo / completo"
              : `Colección / ${padNum(collectionIndex + 1)}`}
          </div>
          <h1>
            {titleWords.map((w, i) =>
              i === 1 ? (
                <em key={i}>{w} </em>
              ) : (
                <span key={i}>{w} </span>
              )
            )}
          </h1>
        </div>
        <div>
          <p className="col-hero__intro">{blurb}</p>
          <div className="col-hero__stats">
            <div>
              <strong>{books.length}</strong>en catálogo
            </div>
            <div>
              <strong>{authorCount}</strong>autores
            </div>
            <div>
              <strong>{publisherCount}</strong>editoriales
            </div>
          </div>
        </div>
      </section>

      {isCatalog && (
        <FilterBar
          filters={filters}
          setFilters={setFilters}
          allBooks={books}
          resultCount={filtered.length}
        />
      )}

      {books.length === 0 && !isCatalog && (
        <div className="col-empty">
          <p>
            Esta colección aún no tiene títulos publicados. <br />
            Mientras tanto, puedes recorrer el catálogo completo.
          </p>
          <Link href="/coleccion/todos" data-cursor="Ver catálogo">
            Ver el catálogo completo →
          </Link>
        </div>
      )}

      {(books.length > 0 || isCatalog) && (
      <div className="col-toolbar">
        <div className="col-toolbar__group">
          <label>
            {filtered.length} título{filtered.length === 1 ? "" : "s"}
          </label>
        </div>
        <div className="col-toolbar__group">
          <label>Ordenar:</label>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            aria-label="Ordenar libros"
            data-cursor="Ordenar"
          >
            <option value="curated">Curaduría</option>
            <option value="price-asc">Precio ↑</option>
            <option value="price-desc">Precio ↓</option>
            <option value="year-desc">Más reciente</option>
            <option value="year-asc">Más antiguo</option>
            <option value="title">Título A–Z</option>
          </select>
        </div>
        <div className="col-toolbar__view">
          <button
            type="button"
            className={view === "grid" ? "is-active" : ""}
            onClick={() => setView("grid")}
            data-cursor="Vista cuadrícula"
          >
            ⊞ Cuadrícula
          </button>
          <button
            type="button"
            className={view === "list" ? "is-active" : ""}
            onClick={() => setView("list")}
            data-cursor="Vista lista"
          >
            ≡ Lista
          </button>
        </div>
      </div>
      )}

      {view === "grid" ? (
        <div className="col-grid">
          {visible.map((b, i) => (
            <Card key={b.id} book={b} index={i} />
          ))}
        </div>
      ) : (
        <div style={{ padding: "clamp(40px, 6vh, 80px) var(--pad-x)" }}>
          {visible.map((b, i) => (
            <BookRow key={b.id} book={b} index={i} />
          ))}
        </div>
      )}

      {sorted.length === 0 && (books.length > 0 || isCatalog) && (
        <div className="col-empty">
          <p>
            Nada por acá con esos filtros. <br />
            Probá soltando alguno.
          </p>
          <button
            type="button"
            onClick={() => setFilters(NO_FILTERS)}
            data-cursor="Limpiar"
          >
            Limpiar filtros →
          </button>
        </div>
      )}

      {sorted.length > 0 && (
        <div className="col-pager col-pager--infinite" ref={sentinelRef}>
          {hasMore ? (
            <span className="col-pager__loading">
              <span className="col-pager__ink" aria-hidden="true"></span>
              Cargando más títulos…
            </span>
          ) : (
            <span className="col-pager__end">
              Fin del catálogo — {sorted.length} título
              {sorted.length === 1 ? "" : "s"}
            </span>
          )}
        </div>
      )}
    </div>
  )
}

export default CollectionView
