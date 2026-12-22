"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react"
import { usePathname, useRouter } from "next/navigation"
import {
  addToWishlist,
  getInterestCounts,
  removeFromWishlist,
  setInterestNotify,
  startWishlistLogin,
  type WishlistIds,
} from "@lib/data/wishlist"
import { INTEREST_COUNT_DISPLAY, INTEREST_ENABLED, WISHLIST_MODEL, type WishlistType } from "@lib/wishlist-config"
import { createOpenerTracker, restoreOnClose } from "./opener-tracker"
import type { Book } from "../data/books"
import WishModal from "../components/WishModal"
import Toast, { type ToastItem } from "../components/Toast"

/** The few book fields the wishlist UI needs; small enough to pass from server components. */
export type WishBook = Pick<Book, "id" | "title"> & Partial<Pick<Book, "author" | "coverUrl" | "color" | "fg" | "origin" | "importStage" | "interestAllowed">>

export const toWishBook = (book: Book): WishBook => ({
  id: book.id, title: book.title, author: book.author, coverUrl: book.coverUrl, color: book.color, fg: book.fg,
  origin: book.origin ?? null, importStage: book.importStage ?? null, interestAllowed: book.interestAllowed === true,
})

/* ---------- Pure state (exported for tests) ---------- */

export type WishlistState = {
  saved: Set<string>
  /** product id → e-mail notice on arrival */
  interest: Map<string, boolean>
  /** Last interest counts the server reported. */
  counts: Map<string, number>
  /** This reader's optimistic changes since those counts were read. */
  countDelta: Map<string, number>
  /** `${list}:${id}` keys with a request on the way; a second toggle is ignored. */
  inFlight: Set<string>
  /** False while a signed-in reader's ids could not be read; the account pages then seed what they list. */
  known: boolean
}

export type WishlistAction =
  | { type: "hydrate"; ids: WishlistIds | null; signedIn?: boolean }
  | { type: "seed"; saved?: string[]; interest?: Array<{ product_id: string; notify: boolean }> }
  | { type: "start"; list: WishlistType; id: string; on: boolean; notify?: boolean }
  | { type: "commit"; list: WishlistType; id: string; count?: number | null }
  | { type: "rollback"; list: WishlistType; id: string; on: boolean; notify?: boolean }
  | { type: "notify"; id: string; notify: boolean }
  | { type: "counts"; counts: Record<string, number> }

export const wishlistKey = (list: WishlistType, id: string) => `${list}:${id}`

export const emptyWishlistState = (): WishlistState => ({
  saved: new Set(), interest: new Map(), counts: new Map(), countDelta: new Map(), inFlight: new Set(), known: true,
})

const bump = (delta: Map<string, number>, id: string, by: number) => {
  const next = new Map(delta)
  const value = (next.get(id) ?? 0) + by
  if (value) next.set(id, value)
  else next.delete(id)
  return next
}

/** Applies (or, with `undo`, reverts) one optimistic change. */
function apply(state: WishlistState, list: WishlistType, id: string, on: boolean, notify = true): WishlistState {
  if (list === "saved") {
    const saved = new Set(state.saved)
    if (on) saved.add(id)
    else saved.delete(id)
    return { ...state, saved }
  }
  const was = state.interest.has(id)
  const interest = new Map(state.interest)
  if (on) interest.set(id, notify)
  else interest.delete(id)
  return { ...state, interest, countDelta: was === on ? state.countDelta : bump(state.countDelta, id, on ? 1 : -1) }
}

export function wishlistReducer(state: WishlistState, action: WishlistAction): WishlistState {
  switch (action.type) {
    case "hydrate": {
      // Signed in but the ids are unavailable: keep what is known instead of showing empty lists.
      if (!action.ids && action.signedIn) return state.known ? { ...state, known: false } : state
      const saved = new Set(action.ids?.saved ?? [])
      const interest = new Map((action.ids?.interest ?? []).map(item => [item.product_id, item.notify !== false] as const))
      // A request still on the way wins over the snapshot that raced it.
      for (const key of Array.from(state.inFlight)) {
        const [list, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)]
        if (list === "saved") {
          if (state.saved.has(id)) saved.add(id)
          else saved.delete(id)
        } else if (state.interest.has(id)) interest.set(id, state.interest.get(id)!)
        else interest.delete(id)
      }
      return { ...state, saved, interest, inFlight: action.ids ? state.inFlight : new Set(), known: true }
    }
    case "seed": {
      // Only fills in for ids that could not be read; a real snapshot always wins.
      if (state.known) return state
      const saved = new Set(state.saved)
      const interest = new Map(state.interest)
      for (const id of action.saved ?? []) saved.add(id)
      for (const item of action.interest ?? []) if (!interest.has(item.product_id)) interest.set(item.product_id, item.notify !== false)
      if (saved.size === state.saved.size && interest.size === state.interest.size) return state
      return { ...state, saved, interest }
    }
    case "start": {
      const key = wishlistKey(action.list, action.id)
      if (state.inFlight.has(key)) return state
      const next = apply(state, action.list, action.id, action.on, action.notify)
      return { ...next, inFlight: new Set(state.inFlight).add(key) }
    }
    case "commit": {
      const inFlight = new Set(state.inFlight)
      inFlight.delete(wishlistKey(action.list, action.id))
      if (typeof action.count !== "number") return { ...state, inFlight }
      const counts = new Map(state.counts).set(action.id, action.count)
      const countDelta = new Map(state.countDelta)
      countDelta.delete(action.id)
      return { ...state, inFlight, counts, countDelta }
    }
    case "rollback": {
      const key = wishlistKey(action.list, action.id)
      if (!state.inFlight.has(key)) return state
      const next = apply(state, action.list, action.id, !action.on, action.notify)
      const inFlight = new Set(state.inFlight)
      inFlight.delete(key)
      return { ...next, inFlight }
    }
    case "notify": {
      if (!state.interest.has(action.id)) return state
      return { ...state, interest: new Map(state.interest).set(action.id, action.notify) }
    }
    case "counts": {
      let changed = false
      const counts = new Map(state.counts)
      const countDelta = new Map(state.countDelta)
      for (const [id, count] of Object.entries(action.counts)) {
        // Only missing ids are asked for, so a known count came from a newer commit.
        if (typeof count !== "number" || state.counts.has(id)) continue
        changed = true
        counts.set(id, count)
        // A fresh number already includes every finished change of this reader.
        if (!state.inFlight.has(wishlistKey("interest", id))) countDelta.delete(id)
      }
      return changed ? { ...state, counts, countDelta } : state
    }
  }
}

/** Server count plus this reader's pending change; null while unknown. */
export function interestCountOf(state: WishlistState, id: string): number | null {
  if (!state.counts.has(id)) return null
  return Math.max(0, state.counts.get(id)! + (state.countDelta.get(id) ?? 0))
}

/* ---------- Provider ---------- */

export type WishModalState =
  | { step: "question"; book: WishBook }
  | { step: "auth"; list: WishlistType; book: WishBook }
  | { step: "confirm"; book: WishBook }
  /** Closes a save that needed a decision: "Solo guardarlo", or a save completed after signing in. */
  | { step: "saved"; book: WishBook }

type ToastInput = Omit<ToastItem, "id">

type WishlistContextValue = {
  ready: boolean
  signedIn: boolean
  customerName: string | null
  state: WishlistState
  modal: WishModalState | null
  /** A failure while the dialog is open: shown inside it, since the page behind is inert. */
  modalError: string | null
  isSaved: (id: string) => boolean
  isInterested: (id: string) => boolean
  isPending: (list: WishlistType, id: string) => boolean
  countFor: (id: string) => number | null
  register: (book: WishBook) => void
  /** Account pages: the entries the server listed, used only while the ids are unknown. */
  seed: (lists: { saved?: string[]; interest?: Array<{ product_id: string; notify: boolean }> }) => void
  requestCounts: (ids: string[]) => void
  toggleSave: (book: WishBook, opener?: HTMLElement | null) => void
  toggleInterest: (book: WishBook, opener?: HTMLElement | null) => void
  setNotify: (id: string, notify: boolean) => void
  login: (book: WishBook, list: WishlistType, notify: boolean) => Promise<void>
  /** "Solo guardarlo": the book is already saved, so only the confirmation is left. */
  justSaved: () => void
  closeModal: () => void
  showToast: (toast: ToastInput) => void
}

const noop = () => {}
const fallbackState = emptyWishlistState()
const WishlistContext = createContext<WishlistContextValue>({
  ready: false, signedIn: false, customerName: null, state: fallbackState, modal: null, modalError: null,
  isSaved: () => false, isInterested: () => false, isPending: () => false, countFor: () => null,
  register: noop, seed: noop, requestCounts: noop, toggleSave: noop, toggleInterest: noop, setNotify: noop,
  login: async () => {}, justSaved: noop, closeModal: noop, showToast: noop,
})

export const useWishlist = () => useContext(WishlistContext)

const SAVED_TOAST: ToastInput = { message: "Guardado en tu lista", href: "/account/saved", linkLabel: "Ver guardados →" }

const isRedirect = (error: unknown) =>
  typeof (error as { digest?: unknown })?.digest === "string" && (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")

/** Model C asks once, right after saving an imported book the reader is not yet interested in. */
const asksForInterest = (book: WishBook, state: WishlistState) =>
  WISHLIST_MODEL === "C" && INTEREST_ENABLED && book.origin === "import" && book.interestAllowed === true && !state.interest.has(book.id)

export function WishlistProvider({ customer, ids, children }: {
  customer: { firstName: string | null } | null
  ids: WishlistIds | null
  children: ReactNode
}) {
  const signedIn = Boolean(customer)
  const [state, dispatch] = useReducer(wishlistReducer, ids, initial => wishlistReducer(emptyWishlistState(), { type: "hydrate", ids: initial, signedIn }))
  const [modal, setModalState] = useState<WishModalState | null>(null)
  const [modalError, setModalError] = useState<string | null>(null)
  const modalRef = useRef(modal)
  modalRef.current = modal
  const setModal = useCallback((next: WishModalState | null) => {
    setModalError(null)
    setModalState(next)
  }, [])
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const stateRef = useRef(state)
  stateRef.current = state
  const inFlightRef = useRef(new Set<string>())
  const registry = useRef(new Map<string, WishBook>())
  const countQueue = useRef(new Set<string>())
  /** Ids already asked for: a failed or empty answer is not retried on every render. */
  const countRequested = useRef(new Set<string>())
  const countTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const openerRef = useRef(createOpenerTracker())
  const toastId = useRef(0)
  const router = useRouter()
  const pathname = usePathname()

  // A server refresh (revalidatePath, sign-in, sign-out) brings the authoritative ids.
  const firstIds = useRef(true)
  useEffect(() => {
    if (firstIds.current) { firstIds.current = false; return }
    dispatch({ type: "hydrate", ids, signedIn })
  }, [ids, signedIn])

  const showToast = useCallback((toast: ToastInput) => {
    const id = ++toastId.current
    setToasts(list => [...list.slice(-2), { ...toast, id }])
    setTimeout(() => setToasts(list => list.filter(item => item.id !== id)), 5000)
  }, [])
  const dismissToast = useCallback((id: number) => setToasts(list => list.filter(item => item.id !== id)), [])
  /** Error feedback goes inside the open dialog (the toasts behind it are inert), else to a toast. */
  const showError = useCallback((message: string) => {
    if (modalRef.current) setModalError(message)
    else showToast({ message, tone: "error" })
  }, [showToast])

  const openModal = useCallback((next: WishModalState, opener?: HTMLElement | null) => {
    openerRef.current.capture(opener, document.activeElement as HTMLElement | null, document.body)
    setModal(next)
  }, [setModal])
  const closeModal = useCallback(() => setModal(null), [setModal])
  // Restore after cleanup on an open -> closed transition, never on the closed mount.
  const wasOpenRef = useRef(false)
  useEffect(() => {
    restoreOnClose(openerRef.current, wasOpenRef, Boolean(modal))
  }, [modal])

  const register = useCallback((book: WishBook) => { registry.current.set(book.id, book) }, [])
  const seed = useCallback((lists: { saved?: string[]; interest?: Array<{ product_id: string; notify: boolean }> }) =>
    dispatch({ type: "seed", ...lists }), [])

  const requestCounts = useCallback((productIds: string[]) => {
    if (!INTEREST_ENABLED || INTEREST_COUNT_DISPLAY === "never") return
    for (const id of productIds) {
      if (!id || stateRef.current.counts.has(id) || countRequested.current.has(id)) continue
      countRequested.current.add(id)
      countQueue.current.add(id)
    }
    if (countTimer.current || !countQueue.current.size) return
    countTimer.current = setTimeout(async () => {
      countTimer.current = null
      const queued = Array.from(countQueue.current)
      countQueue.current.clear()
      for (let i = 0; i < queued.length; i += 100) {
        const counts = await getInterestCounts(queued.slice(i, i + 100)).catch(() => ({}))
        dispatch({ type: "counts", counts })
      }
    }, 0)
  }, [])

  /** Optimistic change → server action → commit, or rollback with an error toast. */
  const run = useCallback(async (list: WishlistType, book: WishBook, on: boolean, notify?: boolean, opener?: HTMLElement | null) => {
    const key = wishlistKey(list, book.id)
    if (inFlightRef.current.has(key)) return null
    inFlightRef.current.add(key)
    const previousNotify = stateRef.current.interest.get(book.id)
    dispatch({ type: "start", list, id: book.id, on, notify })
    try {
      const result = on ? await addToWishlist(book.id, list, notify) : await removeFromWishlist(book.id, list)
      if (!result.ok) {
        dispatch({ type: "rollback", list, id: book.id, on, notify: previousNotify })
        if (result.loginRequired) openModal({ step: "auth", list, book }, opener)
        else showError(result.error ?? "No pudimos actualizar tu lista. Inténtalo de nuevo.")
        return null
      }
      dispatch({ type: "commit", list, id: book.id, count: result.interestCount })
      return result
    } catch {
      dispatch({ type: "rollback", list, id: book.id, on, notify: previousNotify })
      showError("No pudimos actualizar tu lista. Revisa tu conexión e inténtalo de nuevo.")
      return null
    } finally {
      inFlightRef.current.delete(key)
    }
  }, [openModal, showError])

  const toggleSave = useCallback((book: WishBook, opener?: HTMLElement | null) => {
    if (!signedIn) return openModal({ step: "auth", list: "saved", book }, opener)
    const on = !stateRef.current.saved.has(book.id)
    const ask = on && asksForInterest(book, stateRef.current)
    void run("saved", book, on, undefined, opener).then(result => {
      if (!result) return
      if (!on) showToast({ message: "Quitado de tus guardados" })
      else if (ask) {
        requestCounts([book.id])
        openModal({ step: "question", book }, opener)
      } else showToast(SAVED_TOAST)
    })
  }, [signedIn, openModal, run, showToast, requestCounts])

  const toggleInterest = useCallback((book: WishBook, opener?: HTMLElement | null) => {
    if (!INTEREST_ENABLED || !book.interestAllowed) return
    if (!signedIn) return openModal({ step: "auth", list: "interest", book }, opener)
    const on = !stateRef.current.interest.has(book.id)
    void run("interest", book, on, on ? true : undefined, opener).then(result => {
      if (!result) return
      if (on) openModal({ step: "confirm", book }, opener)
      else showToast({ message: "Quitaste tu interés en este libro" })
    })
  }, [signedIn, openModal, run, showToast])

  const setNotify = useCallback((id: string, notify: boolean) => {
    const previous = stateRef.current.interest.get(id)
    if (previous === undefined || previous === notify) return
    dispatch({ type: "notify", id, notify })
    void setInterestNotify(id, notify).then(
      result => { if (!result.ok) throw new Error(result.error) },
    ).catch(() => {
      dispatch({ type: "notify", id, notify: previous })
      showError("No pudimos cambiar el aviso. Inténtalo de nuevo.")
    })
  }, [showError])

  const login = useCallback(async (book: WishBook, list: WishlistType, notify: boolean) => {
    try {
      await startWishlistLogin({ productId: book.id, type: list, notify, returnTo: `${window.location.pathname}${window.location.search}` })
    } catch (error) {
      if (isRedirect(error)) throw error
      showError("No pudimos iniciar sesión. Inténtalo de nuevo.")
    }
  }, [showError])

  const justSaved = useCallback(() => {
    setModal(modalRef.current ? { step: "saved", book: modalRef.current.book } : null)
  }, [setModal])

  // Back from Google: ?wl=saved|interest|error&wl_pid=… tells what the replay did.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const result = params.get("wl")
    if (!result) return
    const productId = params.get("wl_pid") ?? ""
    params.delete("wl")
    params.delete("wl_pid")
    const query = params.toString()
    router.replace(`${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`, { scroll: false })
    // The URL alone proves nothing: only a signed-in reader whose lists hold the book gets a confirmation.
    if (!signedIn) return
    const book = registry.current.get(productId) ?? { id: productId, title: "" }
    if (result === "saved" && productId && stateRef.current.saved.has(productId)) {
      if (asksForInterest(book, stateRef.current)) {
        requestCounts([productId])
        openModal({ step: "question", book })
      } else openModal({ step: "saved", book })
    } else if (result === "interest" && productId && stateRef.current.interest.has(productId)) {
      requestCounts([productId])
      openModal({ step: "confirm", book })
    } else if (result === "error") showToast({ message: "Ya iniciaste sesión, pero no pudimos guardar tu elección. Inténtalo de nuevo.", tone: "error" })
  }, [pathname, router, signedIn, openModal, showToast, requestCounts])

  const value = useMemo<WishlistContextValue>(() => ({
    ready: true, signedIn, customerName: customer?.firstName ?? null, state, modal, modalError,
    isSaved: id => state.saved.has(id),
    isInterested: id => state.interest.has(id),
    isPending: (list, id) => state.inFlight.has(wishlistKey(list, id)),
    countFor: id => interestCountOf(state, id),
    register, seed, requestCounts, toggleSave, toggleInterest, setNotify, login, justSaved, closeModal, showToast,
  }), [signedIn, customer?.firstName, state, modal, modalError, register, seed, requestCounts, toggleSave, toggleInterest, setNotify, login, justSaved, closeModal, showToast])

  return (
    <WishlistContext.Provider value={value}>
      {children}
      {modal && <WishModal />}
      <Toast toasts={toasts} onDismiss={dismissToast} />
    </WishlistContext.Provider>
  )
}
