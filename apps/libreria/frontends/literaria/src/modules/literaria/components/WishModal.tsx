"use client"

import Link from "next/link"
import { useEffect, useId, useRef, useTransition } from "react"
import GoogleMark from "@modules/account/components/google-button/google-mark"
import { INTEREST_COUNT_DISPLAY } from "@lib/wishlist-config"
import { useModal } from "../lib/use-modal"
import { useWishlist, type WishBook } from "../lib/wishlist-store"
import { readers } from "./InterestButton"

const Title = ({ book }: { book: WishBook }) => book.title ? <em>{book.title}</em> : <>este libro</>

/** The book cover; after the reader acts, a seal says what happened (♥ saved, ✓ interest). */
const MiniCover = ({ book, seal }: { book: WishBook; seal?: "saved" | "interest" }) => (
  <div className="wish-modal__book" aria-hidden="true">
    <div className="wish-modal__cover" style={{ background: book.color, color: book.fg }}>
      {book.coverUrl
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={book.coverUrl} alt="" />
        : <span>{book.title}</span>}
    </div>
    {seal && <span className={`wish-modal__seal wish-modal__seal--${seal}`}>{seal === "saved" ? "♥" : "✓"}</span>}
  </div>
)

/** Question (model C), sign-in gate and confirmations, in one accessible dialog. */
const WishModal = () => {
  const { modal, modalError, closeModal, countFor, toggleInterest, justSaved, login, customerName, state, setNotify } = useWishlist()
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const [signingIn, startSignIn] = useTransition()
  useModal(ref, closeModal)
  // The dialog stays mounted from one step to the next: the button that had focus is gone,
  // so focus moves back into the dialog and the new content is announced from its start.
  const step = modal?.step
  const firstStep = useRef(true)
  useEffect(() => {
    if (firstStep.current) { firstStep.current = false; return }
    if (!step) return
    const heading = ref.current?.querySelector<HTMLElement>(".wish-modal__title")
    if (!heading) return closeRef.current?.focus()
    heading.tabIndex = -1
    heading.focus()
  }, [step])
  if (!modal) return null

  const { book } = modal
  const count = countFor(book.id)
  const showCount = INTEREST_COUNT_DISPLAY !== "never" && count !== null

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
        <button type="button" className="wish-modal__close" onClick={closeModal} aria-label="Cerrar" ref={closeRef} autoFocus>×</button>

        {modalError && <p className="wish-modal__error" role="alert">{modalError}</p>}

        {modal.step === "question" && <>
          <MiniCover book={book} seal="saved" />
          <div className="wish-modal__eyebrow">♥ Guardado en tu lista</div>
          <h2 id={titleId} className="wish-modal__title">
            ¿Quieres que prioricemos traer <Title book={book} /> a stock local?
          </h2>
          {showCount && <p className="wish-modal__text">
            {count! > 0 ? <>Ya hay <strong>{readers(count!)}</strong> interesados.</> : <>Aún nadie lo ha marcado: serías el primero.</>}
          </p>}
          <p className="wish-modal__note">Es una señal para decidir qué traer: no es una compra ni una reserva.</p>
          <div className="wish-modal__actions">
            <button type="button" className="wish-modal__primary" onClick={(e) => toggleInterest(book, e.currentTarget)}>
              Sí, me interesa
            </button>
            <button type="button" className="wish-modal__secondary" onClick={justSaved}>Solo guardarlo</button>
          </div>
        </>}

        {modal.step === "auth" && <>
          <div className="wish-modal__gate">
            <MiniCover book={book} />
            <div>
              <h2 id={titleId} className="wish-modal__title">
                {modal.list === "saved"
                  ? <>Guarda <Title book={book} /> para después</>
                  : <>Cuéntanos que te interesa <Title book={book} /></>}
              </h2>
              <p className="wish-modal__text">
                {modal.list === "saved"
                  ? "Inicia sesión con Google y tu lista quedará en tu cuenta, en cualquier dispositivo."
                  : "Inicia sesión con Google para sumar tu interés. No es una compra: cuando llegue, decides si lo compras."}
              </p>
              {modal.list === "interest" && showCount && count! > 0 && (
                <p className="wish-modal__text">Ya hay <strong>{readers(count!)}</strong> interesados.</p>
              )}
            </div>
          </div>
          {/* The arrival notice is offered once the interest is recorded (confirmation step); it starts on. */}
          <div className="wish-modal__actions">
            <button
              type="button"
              className="wish-modal__primary wish-modal__google"
              disabled={signingIn}
              aria-busy={signingIn}
              onClick={() => startSignIn(() => login(book, modal.list, true))}
            >
              <GoogleMark />
              <span>{signingIn ? "Abriendo Google…" : "Continuar con Google"}</span>
            </button>
          </div>
        </>}

        {modal.step === "confirm" && <>
          <MiniCover book={book} seal="interest" />
          <div className="wish-modal__eyebrow">✓ Te interesa</div>
          <h2 id={titleId} className="wish-modal__title">Listo{customerName ? `, ${customerName}` : ""}.</h2>
          <p className="wish-modal__text">
            Sumaste tu interés en <Title book={book} />.
            {showCount && count! > 0 && <> Ya son <strong>{readers(count!)}</strong>…</>}
          </p>
          <p className="wish-modal__note">No es una compra: cuando llegue, decides si lo compras.</p>
          {state.interest.has(book.id) && (
            <label className="wish-modal__check">
              <input type="checkbox" checked={state.interest.get(book.id)} onChange={(e) => setNotify(book.id, e.target.checked)} />
              Avisarme por correo cuando llegue a stock local
            </label>
          )}
          <div className="wish-modal__actions">
            <button type="button" className="wish-modal__primary" onClick={closeModal}>Seguir explorando</button>
            <Link href="/account/import-interest" className="wish-modal__secondary" onClick={closeModal}>Ver mi lista →</Link>
          </div>
        </>}

        {modal.step === "saved" && <>
          <MiniCover book={book} seal="saved" />
          <div className="wish-modal__eyebrow">♥ Guardado en tu lista</div>
          <h2 id={titleId} className="wish-modal__title">
            Listo{customerName ? `, ${customerName}` : ""}. <Title book={book} /> quedó en tus guardados.
          </h2>
          <div className="wish-modal__actions">
            <button type="button" className="wish-modal__primary" onClick={closeModal}>Seguir explorando</button>
            <Link href="/account/saved" className="wish-modal__secondary" onClick={closeModal}>Ver guardados →</Link>
          </div>
        </>}
      </div>
    </div>
  )
}

export default WishModal
