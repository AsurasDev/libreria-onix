import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoader } from '../support/load.mjs'

const { createOpenerTracker, restoreOnClose } = createLoader()('modules/literaria/lib/opener-tracker.ts')

const button = (name) => {
  const node = { name, isConnected: true, focusCalls: 0, focus: () => { node.focusCalls++ } }
  return node
}

// Owner (Shell / WishlistProvider): one tracker, one "was open" ref, and the
// layout effect body queued per commit and flushed later, as React may do.
function owner() {
  const tracker = createOpenerTracker()
  const wasOpen = { current: false }
  const queued = []
  return {
    tracker,
    commit: (isOpen) => queued.push(() => restoreOnClose(tracker, wasOpen, isOpen)),
    flush: () => queued.splice(0).map((fn) => fn()),
  }
}

test('#4 a click captured between the closed first render and its effect flush is not consumed', () => {
  const o = owner()
  const opener = button('Buscar')
  o.commit(false) // first render, closed; its effect is still pending
  o.tracker.capture(opener, null) // early click on Buscar (openSearch)
  assert.deepEqual(o.flush(), [false], 'closed mount effect does not restore')
  assert.equal(opener.focusCalls, 0, 'no early focus on Buscar')
  assert.equal(o.tracker.isOpen, true, 'the fresh capture survives')

  o.commit(true); o.flush() // the search opens
  assert.equal(opener.focusCalls, 0)
  o.commit(false); assert.deepEqual(o.flush(), [true], 'the real close restores')
  assert.equal(opener.focusCalls, 1, 'focus returns to Buscar on the final Escape')
  assert.equal(o.tracker.isOpen, false)
})

test('#4 a capture that lands while open=true is already committed but not flushed still restores once', () => {
  const o = owner()
  const opener = button('Buscar')
  o.commit(false)
  o.tracker.capture(opener, null)
  o.commit(true) // both commits flush together
  o.flush()
  assert.equal(opener.focusCalls, 0)
  o.commit(false); o.flush()
  assert.equal(opener.focusCalls, 1)
})

test('#4 closed mount, StrictMode re-run and later closed renders never restore', () => {
  const o = owner()
  const opener = button('Buscar')
  o.commit(false); o.commit(false); o.flush() // StrictMode double invoke
  o.tracker.capture(opener, null)
  o.commit(false); o.flush() // unrelated re-render before opening
  assert.equal(opener.focusCalls, 0)
  assert.equal(o.tracker.isOpen, true)
})

test('#4 each real close restores exactly once, and a later open captures again', () => {
  const o = owner()
  const first = button('Buscar'); const second = button('Corazón')
  o.commit(false); o.flush()
  o.tracker.capture(first, null); o.commit(true); o.flush()
  o.tracker.capture(second, null) // Ctrl+K while open keeps the first opener
  o.commit(false); o.flush()
  o.commit(false); o.flush() // re-render while closed: no second restore
  assert.equal(first.focusCalls, 1); assert.equal(second.focusCalls, 0)

  o.tracker.capture(second, null); o.commit(true); o.flush()
  o.commit(false); o.flush()
  assert.equal(second.focusCalls, 1); assert.equal(first.focusCalls, 1)
})

test('#4 a detached opener is not focused on close', () => {
  const o = owner()
  const opener = button('Buscar')
  o.commit(false); o.flush()
  o.tracker.capture(opener, null); o.commit(true); o.flush()
  opener.isConnected = false
  o.commit(false)
  assert.deepEqual(o.flush(), [false])
  assert.equal(opener.focusCalls, 0)
  assert.equal(o.tracker.isOpen, false, 'tracker released for the next open')
})
