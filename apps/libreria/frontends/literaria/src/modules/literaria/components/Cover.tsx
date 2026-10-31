import { storeName } from "@lib/store-brand"
import CoverArtwork from "./CoverArtwork"
import type { Book } from "../data/books"

type Size = "sm" | "md" | "lg" | "xl"

type Props = {
  book: Book
  rotate?: number
  size?: Size
}

const SIZES: Record<Size, { w: number; h: number; title: number; foot: number }> = {
  sm: { w: 140, h: 210, title: 16, foot: 8 },
  md: { w: 240, h: 360, title: 22, foot: 9 },
  lg: { w: 380, h: 570, title: 40, foot: 11 },
  xl: { w: 480, h: 720, title: 56, foot: 12 },
}

const Cover = ({ book, rotate = -2, size = "md" }: Props) => {
  const s = SIZES[size]
  return (
    <div
      className="cover"
      style={{
        width: s.w,
        height: s.h,
        background: book.color,
        color: book.fg,
        transform: `rotate(${rotate}deg)`,
      }}
    >
      <CoverArtwork book={book}>
      <div
        className="cover__foot"
        style={{ fontSize: s.foot, opacity: 0.7 }}
      >
        {storeName}{book.publisher ? ` · ${book.publisher}` : ""}
      </div>
      <div>
        <div className="cover__title" style={{ fontSize: s.title }}>
          {book.title}
        </div>
        {book.author ? <div className="cover__author">{book.author}</div> : null}
      </div>
      <div
        className="cover__foot"
        style={{
          fontSize: s.foot,
          opacity: 0.7,
          textAlign: "right",
        }}
      >
        {book.pages > 0 ? `${book.pages} pp` : `Edición ${book.year || ""}`.trim()}
      </div>
      </CoverArtwork>
    </div>
  )
}

export default Cover
