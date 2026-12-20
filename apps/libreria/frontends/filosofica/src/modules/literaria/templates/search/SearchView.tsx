"use client"

import FrequentSearches, { recordSearch } from "../../components/FrequentSearches"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"
import BookRow from "../../components/BookRow"
import type { Author, Book, Collection, Publisher } from "../../data/books"
import { isbnScore, norm, padNum } from "../../lib/util"
import {
  isSearchFilterDisabled,
  resolveSearchFilter,
  type SearchFilter,
} from "../../lib/search-filters"

const SEARCH_HINTS = [
  "un autor…",
  "el nombre de un libro…",
  "una ciudad…",
  "un país imaginado…",
  "un planeta…",
  "una palabra suelta…",
  "una editorial pequeña…",
  "el año en que naciste…",
]
type Filter = SearchFilter
type Sort =
  | "relevance"
  | "year-desc"
  | "year-asc"
  | "price-asc"
  | "price-desc"
  | "title"

const score = (text: string | number | undefined, t: string) => {
  if (!t) return 0
  const n = norm(String(text || ""))
  const i = n.indexOf(t)
  if (i < 0) return 0
  if (n === t) return 100
  if (i === 0) return 60
  return 30
}

type SearchViewProps = {
  books: Book[]
  authors: Author[]
  publishers: Publisher[]
  collections: Collection[]
}

const SearchView = ({
  books: BOOKS,
  authors: AUTHORS,
  publishers: PUBLISHERS,
  collections: COLLECTIONS,
}: SearchViewProps) => {
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialQuery = searchParams.get("q") || ""

  const [q, setQ] = useState(initialQuery)
  const [filter, setFilter] = useState<Filter>("todos")
  const [sort, setSort] = useState<Sort>("relevance")
  const [resultLimit, setResultLimit] = useState(24)
  useEffect(() => setResultLimit(24), [q, filter, sort])
  const authorTitleCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const book of BOOKS) counts.set(book.author, (counts.get(book.author) ?? 0) + 1)
    return counts
  }, [BOOKS])
  const [hintIdx, setHintIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => setQ(initialQuery), [initialQuery])
  useEffect(() => { if(initialQuery) recordSearch(initialQuery) }, [initialQuery])

  useEffect(() => {
    if (q) return
    const id = setInterval(
      () => setHintIdx((n) => (n + 1) % SEARCH_HINTS.length),
      2200
    )
    return () => clearInterval(id)
  }, [q])

  const term = norm(q.trim())

  const runSearch = (next?: string) => {
    const v = (next ?? q).trim()
    setQ(v)
    const url = new URL(window.location.href)
    if (v) url.searchParams.set("q", v)
    else url.searchParams.delete("q")
    router.replace(url.pathname + url.search, { scroll: false })
  }

  const bookResults = useMemo(() => {
    if (!term) return [] as { b: Book; s: number }[]
    return BOOKS.map((b) => ({
      b,
      s:
        score(b.title, term) * 1.2 +
        isbnScore(b.isbn, q) * 1.2 +
        score(b.author, term) +
        score(b.publisher, term) * 0.8 +
        score(b.genre, term) * 0.6 +
        score(b.country, term) * 0.4 +
        score(b.year, term) * 0.5 +
        score(b.collection, term) * 0.4,
    })).filter((x) => x.s > 0)
  }, [BOOKS, term, q])

  const authorResults = useMemo(() => {
    if (!term) return [] as { a: Author; s: number }[]
    // Only authors with titles in the catalog: a result must lead somewhere.
    // Without the catalog (it failed to load) no author is hidden.
    const withTitles = BOOKS.length
      ? AUTHORS.filter((a) => (authorTitleCounts.get(a.name) ?? 0) > 0)
      : AUTHORS
    // When the term names an author, a mention in someone else's biography
    // («Nietzsche» in Jung's) is noise: the name matches decide alone.
    const byName = withTitles.filter((a) => score(a.name, term) > 0)
    return (byName.length ? byName : withTitles).map((a) => ({
      a,
      s:
        score(a.name, term) * 1.2 +
        score(a.country, term) * 0.5 +
        score(a.bio, term) * 0.4,
    })).filter((x) => x.s > 0)
  }, [AUTHORS, BOOKS, term, authorTitleCounts])

  const publisherResults = useMemo(() => {
    if (!term) return [] as { p: Publisher; s: number }[]
    return PUBLISHERS.map((p) => ({
      p,
      s:
        score(p.name, term) * 1.2 +
        score(p.city, term) * 0.6 +
        score(p.blurb, term) * 0.3,
    })).filter((x) => x.s > 0)
  }, [PUBLISHERS, term])

  const collectionResults = useMemo(() => {
    if (!term) return [] as { c: Collection; s: number }[]
    return COLLECTIONS.map((c) => ({
      c,
      s: score(c.short, term) * 1.2 + score(c.slug, term) * 0.6,
    })).filter((x) => x.s > 0)
  }, [COLLECTIONS, term])

  const sortedBooks = useMemo(() => {
    const arr = [...bookResults]
    switch (sort) {
      case "price-asc":
        return arr.sort((a, b) => a.b.price - b.b.price)
      case "price-desc":
        return arr.sort((a, b) => b.b.price - a.b.price)
      case "year-asc":
        return arr.sort((a, b) => a.b.year - b.b.year)
      case "year-desc":
        return arr.sort((a, b) => b.b.year - a.b.year)
      case "title":
        return arr.sort((a, b) => a.b.title.localeCompare(b.b.title))
      default:
        return arr.sort((a, b) => b.s - a.s)
    }
  }, [bookResults, sort])

  const counts = {
    total:
      bookResults.length +
      authorResults.length +
      publisherResults.length +
      collectionResults.length,
    books: bookResults.length,
    authors: authorResults.length,
    publishers: publisherResults.length,
    collections: collectionResults.length,
  }

  // A tab left without matches by a new query (e.g. "Autores 0" after searching an
  // ISBN) falls back to "Todos" instead of staying active, disabled and hiding the
  // matches of other types.
  const activeFilter = resolveSearchFilter(filter, counts)
  useEffect(() => {
    if (activeFilter !== filter) setFilter(activeFilter)
  }, [activeFilter, filter])

  const searchExamples = useMemo(
    () => Array.from(new Set([
      ...BOOKS.slice(0, 3).map((book) => book.title),
      ...AUTHORS.slice(0, 3).map((author) => author.name),
      ...PUBLISHERS.slice(0, 3).map((publisher) => publisher.name),
    ])).slice(0, 9),
    [AUTHORS, BOOKS, PUBLISHERS]
  )

  const showBooks =
    (activeFilter === "todos" || activeFilter === "libros") && sortedBooks.length > 0
  const showAuthors =
    (activeFilter === "todos" || activeFilter === "autores") && authorResults.length > 0
  const showPublishers =
    (activeFilter === "todos" || activeFilter === "editoriales") &&
    publisherResults.length > 0
  const showCollections =
    (activeFilter === "todos" || activeFilter === "colecciones") &&
    collectionResults.length > 0

  const suggestion = useMemo(() => {
    if (!term || counts.total > 0) return null
    const cand = [
      ...AUTHORS.map((a) => a.name),
      ...BOOKS.map((b) => b.title),
      ...PUBLISHERS.map((p) => p.name),
    ]
    return cand.find((c) => norm(c).startsWith(term.slice(0, 3))) || null
  }, [AUTHORS, BOOKS, PUBLISHERS, term, counts.total])

  return (
    <div className="page-busqueda">
      <section className="busqueda-hero">
        <div className="footer-find footer-find--page">
          <div className="footer-find__eyebrow">
            <span className="footer-find__eyebrow-mark">↘</span>
            <span>Resultados de búsqueda</span>
            <span className="footer-find__eyebrow-spacer" aria-hidden="true" />
            {/* El tamaño del catálogo acompaña también a una búsqueda en curso, como en el diseño. */}
            <span className="footer-find__eyebrow-hint">
              {BOOKS.length} títulos · {AUTHORS.length} autores ·{" "}
              {PUBLISHERS.length} editoriales
            </span>
          </div>
          <form
            className="footer-find__form"
            onSubmit={(e) => {
              e.preventDefault()
              runSearch()
            }}
            data-cursor="Buscar"
          >
            <span className="footer-find__icon" aria-hidden="true">
              ⌕
            </span>
            <div className="footer-find__inputwrap">
              <input
                ref={inputRef}
                className="footer-find__input"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder=" "
                autoComplete="off"
                aria-label="Busca lo que quieras"
                autoFocus
              />
              {!q && (
                <span
                  className="footer-find__ghost"
                  key={hintIdx}
                  aria-hidden="true"
                >
                  <em>{SEARCH_HINTS[hintIdx]}</em>
                </span>
              )}
            </div>
            <button
              type="submit"
              className="footer-find__go"
              data-cursor="Buscar"
            >
              Buscar<span className="dot">.</span>
            </button>
          </form>
          <FrequentSearches onSearch={runSearch} />
        </div>
      </section>

      {term ? (
        <>
          <div className="bus-summary">
            <div className="bus-summary__lede">
              <span className="bus-summary__count">{counts.total}</span>
              <span className="bus-summary__label">
                {counts.total === 1
                  ? "resultado para "
                  : "resultados para "}
                <em>&quot;{q}&quot;</em>
              </span>
            </div>
            <button
              type="button"
              className="bus-summary__clear"
              onClick={() => runSearch("")}
              data-cursor="Limpiar búsqueda"
            >
              ✕ Limpiar
            </button>
          </div>

          <div className="bus-toolbar">
            <div
              className="bus-toolbar__filters"
              role="group"
              aria-label="Filtrar resultados por tipo"
            >
              {(
                [
                  ["todos", "Todos", counts.total],
                  ["libros", "Libros", counts.books],
                  ["autores", "Autores", counts.authors],
                  ["editoriales", "Editoriales", counts.publishers],
                  ["colecciones", "Colecciones", counts.collections],
                ] as const
              ).map(([id, label, n]) => (
                <button
                  key={id}
                  type="button"
                  className={activeFilter === id ? "is-active" : ""}
                  aria-pressed={activeFilter === id}
                  onClick={() => setFilter(id)}
                  disabled={isSearchFilterDisabled(id, activeFilter, counts)}
                >
                  {label} <span className="bus-toolbar__count">{n}</span>
                </button>
              ))}
            </div>
            <div className="bus-toolbar__sort">
              <label>Ordenar:</label>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as Sort)}
                aria-label="Ordenar resultados"
                data-cursor="Ordenar"
              >
                <option value="relevance">Relevancia</option>
                <option value="year-desc">Más reciente</option>
                <option value="year-asc">Más antiguo</option>
                <option value="price-asc">Precio ↑</option>
                <option value="price-desc">Precio ↓</option>
                <option value="title">Título A–Z</option>
              </select>
            </div>
          </div>

          {counts.total === 0 && (
            <div className="bus-empty">
              <div className="bus-empty__big">
                <em>Sin coincidencias</em>
                <span className="dot">.</span>
              </div>
              <p className="bus-empty__copy">
                No encontramos nada para <em>&quot;{q}&quot;</em> en nuestro
                catálogo.
                {suggestion && (
                  <>
                    {" "}¿Quisiste decir{" "}
                    <button
                      type="button"
                      className="bus-empty__suggest"
                      onClick={() => runSearch(suggestion)}
                    >
                      {suggestion}
                    </button>
                    ?
                  </>
                )}
              </p>
              <div className="bus-empty__actions">
                <Link
                  className="bus-empty__btn bus-empty__btn--primary"
                  href={`/coleccion/todos`}
                >
                  Explorar catálogo
                </Link>
              </div>
            </div>
          )}

          {showCollections && (
            <section className="bus-section">
              <h2 className="bus-section__h">
                <span className="bus-section__num">{padNum(1)}</span>
                Colecciones <em>· {collectionResults.length}</em>
              </h2>
              <div className="bus-grid bus-grid--collections">
                {collectionResults
                  .sort((a, b) => b.s - a.s)
                  .map(({ c }) => (
                    <Link
                      key={c.slug}
                      className="res-card res-card--collection"
                      href={`/coleccion/${c.slug}`}
                      style={{ background: c.bg, color: c.fg }}
                      data-cursor="Ver colección"
                    >
                      <div className="res-card__kind">Colección</div>
                      <div className="res-card__title">{c.short}</div>
                      <div className="res-card__count">
                        {c.count} títulos
                      </div>
                    </Link>
                  ))}
              </div>
            </section>
          )}

          {showAuthors && (
            <section className="bus-section">
              <h2 className="bus-section__h">
                <span className="bus-section__num">{padNum(2)}</span>
                Autores <em>· {authorResults.length}</em>
              </h2>
              <div className="bus-grid bus-grid--authors">
                {authorResults
                  .sort((a, b) => b.s - a.s)
                  .slice(0, resultLimit)
                  .map(({ a }) => {
                    const n = authorTitleCounts.get(a.name) ?? 0
                    return (
                      <Link
                        key={a.slug}
                        className="res-card res-card--author"
                        href={`/autor/${a.slug}`}
                        data-cursor="Ver autor"
                      >
                        <div className="res-card__kind">Autor</div>
                        <div className="res-card__title">{a.name}</div>
                        <div className="res-card__meta">
                          {[a.country, a.born ? `${a.born}${a.died ? `—${a.died}` : ""}` : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                        <div className="res-card__count">
                          {n} {n === 1 ? "título" : "títulos"} en catálogo
                        </div>
                      </Link>
                    )
                  })}
              </div>
            </section>
          )}

          {showPublishers && (
            <section className="bus-section">
              <h2 className="bus-section__h">
                <span className="bus-section__num">{padNum(3)}</span>
                Editoriales <em>· {publisherResults.length}</em>
              </h2>
              <div className="bus-grid bus-grid--publishers">
                {publisherResults
                  .sort((a, b) => b.s - a.s)
                  .map(({ p }) => (
                    <Link
                      key={p.slug}
                      className="res-card res-card--publisher"
                      href={`/editorial/${p.slug}`}
                      data-cursor="Ver editorial"
                    >
                      <div className="res-card__kind">Editorial</div>
                      <div className="res-card__title">{p.name}</div>
                      {p.city || p.since ? (
                        <div className="res-card__meta">
                          {[p.city, p.since ? `desde ${p.since}` : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      ) : null}
                      {p.blurb ? <div className="res-card__blurb">{p.blurb}</div> : null}
                    </Link>
                  ))}
              </div>
            </section>
          )}

          {showBooks && (
            <section className="bus-section">
              <h2 className="bus-section__h">
                <span className="bus-section__num">{padNum(4)}</span>
                Libros <em>· {sortedBooks.length}</em>
              </h2>
              <div className="bus-books">
                {sortedBooks.slice(0, resultLimit).map(({ b }, i) => (
                  <BookRow key={b.id} book={b} index={i} />
                ))}
              </div>
            </section>
          )}
          {((showBooks && sortedBooks.length > resultLimit) ||
            (showAuthors && authorResults.length > resultLimit)) && (
            <div className="bus-empty__actions">
              <button type="button" className="bus-empty__btn bus-empty__btn--primary"
                onClick={() => setResultLimit(limit => limit + 24)}>
                Mostrar más resultados
              </button>
            </div>
          )}
        </>
      ) : (
        <section className="bus-blank">
          <p className="bus-blank__lede">
            Escribí algo arriba<span className="dot">.</span>
            <br />
            Buscamos en <em>libros</em>, <em>autores</em>,{" "}
            <em>editoriales</em>, <em>colecciones</em>, países, ciudades, años,
            géneros… <em>en todo</em>.
          </p>
          {searchExamples.length > 0 ? (
            <div className="bus-blank__examples">
              <div className="bus-blank__col">
                <h4>Explora el catálogo actual</h4>
                <ul>
                  {searchExamples.map((example) => (
                    <li key={example}>
                      <button type="button" onClick={() => runSearch(example)}>
                        {example}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}
        </section>
      )}
    </div>
  )
}

export default SearchView
