"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { PICK_HOVER_DELAY_MS } from "../../home-config"
import type { CardBook } from "../../lib/card"
import {
  GROUP_TEXT,
  bookCount,
  groupBooks,
  groupField,
  groupPage,
  groupTilt,
  initials,
  pubInitials,
  selectedGroup,
  type BookGroup,
  type GroupKind,
  type GroupPage,
} from "../../lib/groups"
import BookCard from "../BookCard"
import ChipBar from "./ChipBar"

export type GroupsViewProps = {
  kind: GroupKind
  /** El catálogo del inicio; los grupos salen de él. */
  books: CardBook[]
  /**
   * Páginas de autor (getAllAuthors) o de editorial (getAllPublishers) que
   * existen; solo con ellas se muestra «Ver autor →» / «Ver editorial →».
   */
  pages: readonly GroupPage[]
  /** Región de la bolsa, para el «+ Añadir» de cada tarjeta. */
  countryCode: string
}

type ItemProps = {
  group: BookGroup<CardBook>
  seal: boolean
  active: boolean
  onPick: (name: string, now?: boolean) => void
  onLeave: () => void
}

/**
 * Imagen representativa sin fotos reales (minimal.jsx, MnAuthorItem): un
 * monograma facetado con las iniciales y «§» en el color de su obra para un
 * autor; un sello circular con las siglas y «ed.» para una editorial.
 */
const GroupItem = ({ group, seal, active, onPick, onLeave }: ItemProps) => {
  const color = group.books[0]?.color ?? "var(--accent)"
  return (
    <button
      type="button"
      className={`mn-author${seal ? " mn-author--seal" : ""}${active ? " is-active" : ""}`}
      aria-pressed={active}
      onMouseEnter={() => onPick(group.name)}
      onMouseLeave={onLeave}
      onFocus={() => onPick(group.name, true)}
      onClick={() => onPick(group.name, true)}
      data-cursor={group.name}
    >
      <span
        className="mn-author__img"
        style={{ "--a": color, "--tilt": `${groupTilt(group.name)}deg` } as React.CSSProperties}
        aria-hidden="true"
      >
        <span className="mn-author__ini">{seal ? pubInitials(group.name) : initials(group.name)}</span>
        <span className="mn-author__mark">{GROUP_TEXT[seal ? "editoriales" : "autores"].mark}</span>
      </span>
      <span className="mn-author__name">{group.name}</span>
      <span className="mn-author__n">{bookCount(group.books.length)}</span>
    </button>
  )
}

/**
 * Categorías «Autores» y «Editoriales» del inicio (minimal.jsx, MnGroups):
 * una barra de una línea con cada autor o editorial, de más libros a menos, y
 * debajo la cuadrícula de sus libros. La selección cambia con el hover (tras
 * una breve espera, para no saltar al pasar el ratón), con el foco o con un clic.
 */
const GroupsView = ({ kind, books, pages, countryCode }: GroupsViewProps) => {
  const text = GROUP_TEXT[kind]
  const groups = useMemo(() => groupBooks(books, groupField(kind)), [books, kind])
  const [selected, setSelected] = useState<string>()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
  }, [])
  useEffect(() => cancel, [cancel])
  const pick = useCallback((name: string, now = false) => {
    cancel()
    if (now) setSelected(name)
    else timer.current = setTimeout(() => setSelected(name), PICK_HOVER_DELAY_MS)
  }, [cancel])

  const current = selectedGroup(groups, selected)
  const href = current ? groupPage(kind, current.name, pages) : null

  return (
    <section className="mn-groups" aria-label={text.title}>
      <ChipBar label={text.plural}>
        {groups.map((group) => (
          <GroupItem
            key={group.name}
            group={group}
            seal={kind === "editoriales"}
            active={group === current}
            onPick={pick}
            onLeave={cancel}
          />
        ))}
      </ChipBar>
      {current ? (
        <>
          <div className="vt-row__head mn-groups__head">
            <h2 className="mn-row__title">{current.name}</h2>
            {href ? (
              <Link className="vt-row__all" href={href} data-cursor={text.cursor}>
                {text.link}
              </Link>
            ) : null}
          </div>
          <div className="mn-groups__books">
            {current.books.map((book, i) => (
              <BookCard key={book.id} book={book} countryCode={countryCode} index={i} />
            ))}
          </div>
        </>
      ) : null}
    </section>
  )
}

export default GroupsView
