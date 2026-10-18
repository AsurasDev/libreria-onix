"use client"

import { useEffect, type RefObject } from "react"

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const visible = (el: HTMLElement) =>
  !el.hasAttribute("hidden") && el.getAttribute("aria-hidden") !== "true"

/**
 * Makes everything outside `container` unreachable (inert + aria-hidden), locks
 * page scroll, traps Tab inside the container and closes on Escape. Everything is
 * undone on unmount. Returning focus to the opener is the Shell's job (see
 * opener-tracker.ts): a dialog cannot know the real opener when it is a lazy-load
 * stand-in that replaces, or is replaced by, another dialog.
 */
export function useModal(
  container: RefObject<HTMLElement | null>,
  onClose: () => void
) {
  // Background: siblings of the dialog and of each of its ancestors up to <body>.
  useEffect(() => {
    const root = container.current
    if (!root) return
    const touched: { el: Element; inert: boolean; ariaHidden: string | null }[] = []
    for (let node: HTMLElement = root; node !== document.body && node.parentElement; node = node.parentElement) {
      for (const sibling of Array.from(node.parentElement.children)) {
        if (sibling === node || sibling.tagName === "SCRIPT") continue
        touched.push({
          el: sibling,
          inert: sibling.hasAttribute("inert"),
          ariaHidden: sibling.getAttribute("aria-hidden"),
        })
        sibling.setAttribute("inert", "")
        sibling.setAttribute("aria-hidden", "true")
      }
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      for (const { el, inert, ariaHidden } of touched) {
        if (!inert) el.removeAttribute("inert")
        if (ariaHidden === null) el.removeAttribute("aria-hidden")
        else el.setAttribute("aria-hidden", ariaHidden)
      }
      document.body.style.overflow = previousOverflow
    }
  }, [container])

  // Escape closes; Tab cycles inside the dialog.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const root = container.current
      if (!root) return
      if (event.key === "Escape") {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== "Tab") return
      const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(visible)
      if (items.length === 0) {
        event.preventDefault()
        root.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (!root.contains(active)) {
        event.preventDefault()
        first.focus()
      } else if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [container, onClose])
}
