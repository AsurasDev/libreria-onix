"use client"

import { useEffect, type RefObject } from "react"

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const visible = (el: HTMLElement) =>
  !el.hasAttribute("hidden") && el.getAttribute("aria-hidden") !== "true"

type Container = RefObject<HTMLElement | null>
type Saved = { inert: boolean; ariaHidden: string | null }

/**
 * Every open dialog shares one stack, so nested dialogs (search -> "Guardar" sign-in
 * gate) behave as one modal system:
 * - only the top dialog receives Escape/Tab (a single document listener);
 * - the background is everything outside the top dialog, lower dialogs included,
 *   and is recomputed from the original attributes whenever the stack changes;
 * - the page scroll lock is taken by the first dialog and released by the last one.
 * Entries are keyed by the component's own ref, so instances never cross and a
 * StrictMode mount -> cleanup -> mount leaves exactly one entry.
 */
const stack: Container[] = []
const handlers = new Map<Container, () => void>()
const originals = new Map<Element, Saved>()
let lockedOverflow: string | null = null

function restoreBackground() {
  originals.forEach(({ inert, ariaHidden }, el) => {
    if (inert) el.setAttribute("inert", "")
    else el.removeAttribute("inert")
    if (ariaHidden === null) el.removeAttribute("aria-hidden")
    else el.setAttribute("aria-hidden", ariaHidden)
  })
}

function applyTop() {
  restoreBackground()
  const top = stack[stack.length - 1]?.current
  if (!top) {
    originals.clear()
    return
  }
  // Background: siblings of the dialog and of each of its ancestors up to <body>.
  for (let node: HTMLElement = top; node !== document.body && node.parentElement; node = node.parentElement) {
    for (const sibling of Array.from(node.parentElement.children)) {
      if (sibling === node || sibling.tagName === "SCRIPT") continue
      if (!originals.has(sibling)) {
        originals.set(sibling, {
          inert: sibling.hasAttribute("inert"),
          ariaHidden: sibling.getAttribute("aria-hidden"),
        })
      }
      sibling.setAttribute("inert", "")
      sibling.setAttribute("aria-hidden", "true")
    }
  }
}

function onKey(event: KeyboardEvent) {
  const top = stack[stack.length - 1]
  const root = top?.current
  if (!root) return
  if (event.key === "Escape") {
    event.preventDefault()
    handlers.get(top)?.()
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

function push(container: Container) {
  if (stack.length === 0) {
    lockedOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    document.addEventListener("keydown", onKey)
  }
  stack.push(container)
  applyTop()
}

function remove(container: Container) {
  const index = stack.lastIndexOf(container)
  if (index === -1) return
  stack.splice(index, 1)
  applyTop()
  if (stack.length === 0) {
    document.removeEventListener("keydown", onKey)
    document.body.style.overflow = lockedOverflow ?? ""
    lockedOverflow = null
  }
}

/**
 * Makes everything outside `container` unreachable (inert + aria-hidden), locks
 * page scroll, traps Tab inside the container and closes on Escape — only while it
 * is the topmost open dialog. Everything is undone on unmount. Returning focus to
 * the opener is the owner's job (see opener-tracker.ts): a dialog cannot know the
 * real opener when it is a lazy-load stand-in that replaces, or is replaced by,
 * another dialog.
 */
export function useModal(container: Container, onClose: () => void) {
  useEffect(() => {
    if (!container.current) return
    push(container)
    return () => remove(container)
  }, [container])

  // Kept apart so a new onClose identity never reorders the stack.
  useEffect(() => {
    handlers.set(container, onClose)
    return () => {
      if (handlers.get(container) === onClose) handlers.delete(container)
    }
  }, [container, onClose])
}

/** Test-only view of the shared state. */
export const __modalStackSize = () => stack.length
