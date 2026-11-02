type Focusable = { focus: () => void; isConnected?: boolean }

/**
 * Remembers which element opened the search so focus can go back to it once the
 * dialog is finally closed. It lives in the Shell (not in the dialog) so it is
 * unaffected by the lazy-load fallback -> real dialog swap, where every stand-in
 * mounts, autofocuses its own button and unmounts.
 */
export function createOpenerTracker() {
  let opener: Focusable | null = null
  let active = false
  return {
    /** First open wins; further opens while already open (Ctrl+K again) keep the original opener. */
    capture(explicit: Focusable | null | undefined, activeElement: Focusable | null | undefined, body?: unknown) {
      if (active) return
      active = true
      const candidate = explicit ?? activeElement ?? null
      opener = candidate && candidate !== body ? candidate : null
    },
    /** Call once the dialog is gone for good; returns whether focus was restored. */
    restore() {
      if (!active) return false
      active = false
      const target = opener
      opener = null
      if (target && target.isConnected !== false) {
        target.focus()
        return true
      }
      return false
    },
    get isOpen() {
      return active
    },
  }
}

type Restorable = { restore: () => boolean }

/**
 * Owner effect body: restores focus only on a real open -> closed transition.
 * The first (closed) mount must not call restore(): a click captured between that
 * render and the flush of its effect would otherwise be consumed before the dialog
 * ever opened, leaving nothing to restore when it really closes.
 */
export function restoreOnClose(tracker: Restorable, wasOpen: { current: boolean }, isOpen: boolean) {
  if (isOpen) {
    wasOpen.current = true
    return false
  }
  if (!wasOpen.current) return false
  wasOpen.current = false
  return tracker.restore()
}
