"use client"

import { useId, useRef, useTransition } from "react"
import { useModal } from "../lib/use-modal"
import { useWishlist, type WishBook } from "../lib/wishlist-store"

const Title = ({ book }: { book: WishBook }) => book.title ? <em>{book.title}</em> : <>este libro</>

const MiniCover = ({ book }: { book: WishBook }) => (
  <div className="wish-modal__cover" style={{ background: book.color, color: book.fg }} aria-hidden="true">
    {book.coverUrl
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={book.coverUrl} alt="" />
      : <span>{book.title}</span>}
  </div>
)

/** Sign-in gate for «Guardar», in an accessible dialog (Segundazo has no interest question). */
const WishModal = () => {
  const { modal, modalError, closeModal, login } = useWishlist()
  const ref = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const [signingIn, startSignIn] = useTransition()
  useModal(ref, closeModal)
  if (!modal) return null

  const { book } = modal

  return (
    <div className="wish-modal" onClick={closeModal}>
      <div
        className="wish-modal__panel"
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="wish-modal__close" onClick={closeModal} aria-label="Cerrar" autoFocus>×</button>

        {modalError && <p className="wish-modal__error" role="alert">{modalError}</p>}

        <div className="wish-modal__gate">
          <MiniCover book={book} />
          <div>
            <h2 id={titleId} className="wish-modal__title">
              Guarda <Title book={book} /> para después
            </h2>
            <p className="wish-modal__text">
              Inicia sesión con Google y tu lista quedará en tu cuenta, en cualquier dispositivo.
            </p>
          </div>
        </div>
        <div className="wish-modal__actions">
          <button
            type="button"
            className="wish-modal__primary"
            disabled={signingIn}
            aria-busy={signingIn}
            onClick={() => startSignIn(() => login(book))}
          >
            {signingIn ? "Abriendo Google…" : "Continuar con Google"}
          </button>
          <button type="button" className="wish-modal__secondary" onClick={closeModal}>Ahora no</button>
        </div>
      </div>
    </div>
  )
}

export default WishModal
