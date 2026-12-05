// Agrupación pura de las categorías «Autores» y «Editoriales» del inicio
// (#62, épica #55; docs/design/filosofica/minimal.jsx: groupBooks, initials,
// pubInitials, MnGroups). Sin DOM, para probarla con node --test.

import { slugify } from "@modules/literaria/lib/util"

export type GroupKind = "autores" | "editoriales"
export type GroupField = "author" | "publisher"

/** Un autor o una editorial con sus libros del catálogo. */
export type BookGroup<T> = { name: string; books: T[] }

/** Lo mínimo de una página de autor o editorial para saber si existe. */
export type GroupPage = { slug: string; name: string }

/** Partículas que no cuentan para las iniciales de un autor. */
const AUTHOR_PARTICLES = /^(de|del|la|von|van)$/i
/** Palabras que no cuentan para las siglas de una editorial. */
const PUBLISHER_PARTICLES = /^(de|del|la|y)$/i

export const groupField = (kind: GroupKind): GroupField => (kind === "autores" ? "author" : "publisher")

/**
 * Iniciales del monograma de un autor: primera letra del primer nombre y del
 * último apellido. Se ignoran los paréntesis, las partículas y, en una autoría
 * compartida («A y B»), todo lo que sigue al primer autor.
 */
export function initials(name: string): string {
  const words = name
    .replace(/\(.*?\)/g, "")
    .split(" y ")[0]
    .trim()
    .split(/\s+/)
    .filter((word) => word && !AUTHOR_PARTICLES.test(word))
  const first = words[0]?.[0] ?? ""
  const last = words.length > 1 ? words[words.length - 1][0] : ""
  return (first + last).toUpperCase()
}

/**
 * Siglas del sello de una editorial: las que ya vienen en mayúsculas («FCE»)
 * se conservan; si no, la inicial de las dos primeras palabras con contenido,
 * o la de la única palabra.
 */
export function pubInitials(name: string): string {
  const clean = name.trim()
  if (/^[A-Z]{2,4}$/.test(clean)) return clean
  const words = clean
    .replace(/&/g, " ")
    .split(/\s+/)
    .filter((word) => word && !PUBLISHER_PARTICLES.test(word))
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase()
  return (words[0]?.[0] ?? clean[0] ?? "").toUpperCase()
}

/** Más libros primero; a igualdad, alfabético en español. */
export const compareGroups = <T>(a: BookGroup<T>, b: BookGroup<T>) =>
  b.books.length - a.books.length || a.name.localeCompare(b.name, "es")

/**
 * Agrupa los libros por autor o por editorial, en el orden de compareGroups.
 * Un libro sin ese dato no forma grupo; los libros conservan el orden del
 * catálogo dentro de su grupo.
 */
export function groupBooks<T extends Partial<Record<GroupField, string | null>>>(
  books: readonly T[],
  field: GroupField,
): BookGroup<T>[] {
  const byName = new Map<string, T[]>()
  for (const book of books) {
    const name = book[field]?.trim()
    if (!name) continue
    const list = byName.get(name)
    if (list) list.push(book)
    else byName.set(name, [book])
  }
  return Array.from(byName, ([name, list]) => ({ name, books: list })).sort(compareGroups)
}

/** El grupo seleccionado o, si ya no existe, el primero. */
export const selectedGroup = <T>(groups: readonly BookGroup<T>[], name?: string) =>
  groups.find((group) => group.name === name) ?? groups[0]

/**
 * Ruta de la página del autor o la editorial, solo si existe: alguna página
 * cuyo slug o nombre coincida con el slug del nombre. Si no, null y no se
 * enlaza.
 */
export function groupPage(kind: GroupKind, name: string, pages: readonly GroupPage[]): string | null {
  const slug = slugify(name)
  if (!slug) return null
  const page = pages.find((p) => p.slug === slug) ?? pages.find((p) => slugify(p.name) === slug)
  if (!page) return null
  return `${kind === "autores" ? "/autor" : "/editorial"}/${page.slug}`
}

/** Inclinación del monograma entre -2° y 2°, estable para cada nombre. */
export const groupTilt = (name: string) => ((name.length * 7) % 5) - 2

export const bookCount = (n: number) => `${n} ${n === 1 ? "libro" : "libros"}`

/** Textos de cada categoría. */
export const GROUP_TEXT: Readonly<Record<GroupKind, { title: string; plural: string; link: string; cursor: string; mark: string }>> =
  Object.freeze({
    autores: { title: "Autores", plural: "autores", link: "Ver autor →", cursor: "Ver autor", mark: "§" },
    editoriales: { title: "Editoriales", plural: "editoriales", link: "Ver editorial →", cursor: "Ver editorial", mark: "ed." },
  })

/** Las páginas de autor y de editorial que existen, por categoría. */
export type GroupPages = Readonly<Record<GroupKind, readonly GroupPage[]>>

export const NO_GROUP_PAGES: GroupPages = Object.freeze({ autores: [], editoriales: [] })

/**
 * Solo el slug y el nombre de cada página, para no enviar biografías ni logos
 * al cliente; una lista que no llega se trata como vacía.
 */
export const toGroupPages = (list: readonly GroupPage[] | null | undefined): GroupPage[] =>
  Array.isArray(list) ? list.map(({ slug, name }) => ({ slug, name })) : []
