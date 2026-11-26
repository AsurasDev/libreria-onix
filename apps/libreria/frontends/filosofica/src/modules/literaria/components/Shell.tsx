"use client"

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react"
import { createOpenerTracker, restoreOnClose } from "../lib/opener-tracker"
import { usePathname } from "next/navigation"
import Nav from "@modules/filosofica/components/Nav"
import { SearchBoundary, SearchNotice } from "./SearchNotice"
import CustomCursor from "./CustomCursor"
import { WishlistProvider } from "../lib/wishlist-store"
import type { WishlistIds } from "@lib/data/wishlist"

// Loaded on demand; the notice keeps the dialog usable while loading or if the chunk fails.
const SearchOverlay = lazy(() => import("./SearchOverlay"))

type Props = {
  cartCount: number
  /** Signed-in reader (with an account), or null. */
  customer?: { firstName: string | null } | null
  wishlistIds?: WishlistIds | null
  children: React.ReactNode
}

const Shell = ({ cartCount, customer = null, wishlistIds = null, children }: Props) => {
  const [open, setOpen] = useState(false)
  const [searchSeed, setSearchSeed] = useState("")
  const pathname = usePathname()
  // The opener is captured here, before any lazy UI mounts, and survives the
  // fallback -> real dialog swap. Focus goes back only when `open` turns false.
  const openerRef = useRef(createOpenerTracker())
  const openSearch = useCallback((seed = "", opener?: HTMLElement | null) => {
    openerRef.current.capture(opener, document.activeElement as HTMLElement | null, document.body)
    setSearchSeed(seed)
    setOpen(true)
  }, [])
  const closeSearch = useCallback(() => setOpen(false), [])

  // Only a real open -> closed transition restores; the closed mount does not, so a
  // click captured before this effect's first flush is not consumed (#4).
  const wasOpenRef = useRef(false)
  useEffect(() => {
    restoreOnClose(openerRef.current, wasOpenRef, open)
  }, [open])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        openSearch("")
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [openSearch])

  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent).detail || ""
      openSearch(typeof detail === "string" ? detail : "")
    }
    window.addEventListener("literaria:open-search", onOpen)
    return () => window.removeEventListener("literaria:open-search", onOpen)
  }, [openSearch])

  // Re-run on every route change: Shell is the persistent layout, so on a
  // client-side navigation only `children` remounts. With an empty dep array the
  // observer set up on first mount never sees the new page's reveal elements,
  // leaving them stuck in their pre-animation state (e.g. hero split-chars
  // translated down, overlapping the marquee). Keying on pathname re-attaches it.
  useEffect(() => {
    const reveals = document.querySelectorAll(".reveal, .reveal-chars, .manifesto")
    const onEntries =
      (observer: IntersectionObserver) => (entries: IntersectionObserverEntry[]) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("is-visible")
            observer.unobserve(e.target)
          }
        })
    const io: IntersectionObserver = new IntersectionObserver(
      (entries) => onEntries(io)(entries),
      { threshold: 0.15, rootMargin: "0px 0px -10% 0px" }
    )
    // Essential first-screen content (data-reveal="eager", e.g. the home intro
    // at the bottom of the 100vh hero) reveals as soon as any part of it is in
    // the viewport. With the scroll threshold and -10% bottom margin, a short
    // block sitting at the fold stayed hidden until the visitor scrolled.
    const eager: IntersectionObserver = new IntersectionObserver(
      (entries) => onEntries(eager)(entries),
      { threshold: 0 }
    )
    reveals.forEach((el) =>
      (el.getAttribute("data-reveal") === "eager" ? eager : io).observe(el)
    )
    return () => {
      io.disconnect()
      eager.disconnect()
    }
  }, [pathname])

  // The wishlist provider also hosts its dialog and toast region, like the search here.
  return (
    <WishlistProvider customer={customer} ids={wishlistIds}>
      <Nav cartCount={cartCount} accountName={customer?.firstName ?? null} />
      {open && (
        <SearchBoundary onClose={closeSearch}>
          <Suspense
            fallback={<SearchNotice message="Cargando buscador…" onClose={closeSearch} />}
          >
            <SearchOverlay
              open={open}
              initialQuery={searchSeed}
              onClose={closeSearch}
            />
          </Suspense>
        </SearchBoundary>
      )}
      <CustomCursor />
      {children}
    </WishlistProvider>
  )
}

export default Shell
