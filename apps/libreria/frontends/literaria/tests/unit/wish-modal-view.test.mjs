import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement
const applicable = !process.cwd().endsWith('/segundazo')
// Literaria moved the arrival notice to the confirmation and added the "saved" step.
const literaria = process.cwd().endsWith('/literaria')

const book = { id: 'p1', title: 'El libro', color: '#123', fg: '#fff', coverUrl: 'cover.jpg', origin: 'import', importStage: 'camino', interestAllowed: true }

const visit = (node, predicate, out = []) => {
  if (Array.isArray(node)) { for (const child of node) visit(child, predicate, out); return out }
  if (!React.isValidElement(node)) return out
  if (typeof node.type === 'function') return visit(node.type(node.props), predicate, out)
  if (predicate(node)) out.push(node)
  visit(node.props.children, predicate, out)
  return out
}

const setup = ({ modal = { step: 'question', list: 'interest', book }, count = 3, display = 'always', pending = false, customerName = 'Ana', interested = true, modalError = null, heading = true } = {}) => {
  const calls = [], stateWrites = [], transitions = []
  const headingNode = heading ? { tabIndex: 0, focus: () => calls.push(['focus:heading']) } : null
  const closeNode = { focus: () => calls.push(['focus:close']) }
  let refIndex = 0
  const refs = [{ current: { querySelector: () => headingNode } }, { current: closeNode }, { current: false }]
  const wishlist = {
    modal, modalError, closeModal: () => calls.push(['close']), countFor: () => count,
    toggleInterest: (...args) => calls.push(['toggle', ...args]), justSaved: () => calls.push(['saved']),
    login: (...args) => calls.push(['login', ...args]), customerName,
    state: { interest: interested ? new Map([[book.id, true]]) : new Map() },
    setNotify: (...args) => calls.push(['notify', ...args]),
  }
  const mockReact = {
    ...React,
    useRef: () => refs[refIndex++], useId: () => 'wish-title', useState: initial => [initial, value => stateWrites.push(value)],
    useTransition: () => [pending, fn => transitions.push(Promise.resolve().then(fn))], useEffect: fn => fn(),
  }
  const Modal = createLoader({
    react: mockReact,
    'next/link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
    '@lib/wishlist-config': { INTEREST_COUNT_DISPLAY: display },
    '../lib/use-modal': { useModal: (...args) => calls.push(['useModal', ...args]) },
    '../lib/wishlist-store': { useWishlist: () => wishlist },
    './InterestButton': { readers: value => `${value} lector${value === 1 ? '' : 'es'}` },
  })('modules/literaria/components/WishModal.tsx').default
  return { Modal, calls, stateWrites, transitions }
}

if (applicable) test('wish question shows positive, zero and hidden demand counts and wires both choices', async () => {
  let x = setup()
  let tree = x.Modal()
  let html = await renderHtml(tree)
  assert.match(html, /Guardado en tu lista/)
  assert.match(html, /El libro/)
  assert.match(html, /3 lectores.*interesados/)
  assert.match(html, /no es una compra ni una reserva/)
  assert.ok(x.calls.some(call => call[0] === 'focus:heading'))
  const primary = visit(tree, node => node.type === 'button' && node.props.className === 'wish-modal__primary')[0]
  const secondary = visit(tree, node => node.type === 'button' && node.props.className === 'wish-modal__secondary')[0]
  const target = { id: 'yes' }
  primary.props.onClick({ currentTarget: target })
  secondary.props.onClick()
  assert.ok(x.calls.some(call => call[0] === 'toggle' && call[2] === target))
  assert.ok(x.calls.some(call => call[0] === 'saved'))
  tree.props.onClick()
  tree.props.children.props.onClick({ stopPropagation: () => x.calls.push(['stop']) })
  assert.ok(x.calls.some(call => call[0] === 'close'))

  x = setup({ count: 0, heading: false, modal: { step: 'question', list: 'interest', book: { ...book, title: '' } } })
  html = (await renderHtml(x.Modal())).replaceAll('<!-- -->', '')
  assert.match(html, /este libro/)
  assert.match(html, /serías el primero/)
  assert.ok(x.calls.some(call => call[0] === 'focus:close'))

  x = setup({ count: 5, display: 'never' })
  html = await renderHtml(x.Modal())
  assert.doesNotMatch(html, /interesados/)
})

if (applicable) test('auth gate covers saved and interest copy, cover fallbacks, notice choice and pending login', async () => {
  let x = setup({ modal: { step: 'auth', list: 'saved', book }, pending: false })
  let tree = x.Modal()
  let html = await renderHtml(tree)
  assert.match(html, /src="cover.jpg"/)
  assert.match(html, /Guarda <em>El libro<\/em> para después/)
  assert.doesNotMatch(html, /Avisarme por correo/)
  let primary = visit(tree, node => node.type === 'button' && String(node.props.className).includes('wish-modal__primary'))[0]
  primary.props.onClick()
  await Promise.all(x.transitions)
  assert.ok(x.calls.some(call => call[0] === 'login' && call[2] === 'saved' && call[3] === true))

  x = setup({ modal: { step: 'auth', list: 'interest', book: { ...book, coverUrl: undefined } }, pending: true })
  tree = x.Modal()
  html = await renderHtml(tree)
  assert.match(html, /Cuéntanos que te interesa/)
  assert.match(html, /Abriendo Google/)
  assert.match(html, /disabled=""/)
  if (!literaria) {
    assert.match(html, /Avisarme por correo/)
    const checkbox = visit(tree, node => node.type === 'input')[0]
    checkbox.props.onChange({ target: { checked: false } })
    assert.deepEqual(x.stateWrites, [false])
    return
  }
  // The arrival notice is chosen on the confirmation, once the interest exists.
  assert.doesNotMatch(html, /Avisarme por correo/)
  assert.match(html, /Ya hay <strong>3 lectores<\/strong> interesados/)
  assert.doesNotMatch(html, /Ahora no/)
  assert.equal(visit(tree, node => node.type === 'input').length, 0)
  primary = visit(tree, node => node.type === 'button' && String(node.props.className).includes('wish-modal__primary'))[0]
  primary.props.onClick()
  await Promise.all(x.transitions)
  assert.ok(x.calls.some(call => call[0] === 'login' && call[2] === 'interest' && call[3] === true))

  x = setup({ modal: { step: 'auth', list: 'interest', book }, count: 0 })
  assert.doesNotMatch(await renderHtml(x.Modal()), /Ya hay/)
})

if (literaria) test('saved step confirms the save with a seal and a link to the list', async () => {
  let x = setup({ modal: { step: 'saved', book } })
  const tree = x.Modal()
  const html = (await renderHtml(tree)).replaceAll('<!-- -->', '')
  assert.match(html, /Listo, Ana\. <em>El libro<\/em> quedó en tus guardados/)
  assert.match(html, /wish-modal__seal--saved/)
  assert.match(html, /href="\/account\/saved"/)
  for (const node of visit(tree, node => (node.type === 'button' || node.type === 'a') && typeof node.props.onClick === 'function')) node.props.onClick()
  assert.ok(x.calls.filter(call => call[0] === 'close').length >= 2)
  x = setup({ modal: { step: 'saved', book }, customerName: '' })
  assert.match((await renderHtml(x.Modal())).replaceAll('<!-- -->', ''), /Listo\. <em>El libro/)
})

if (applicable) test('confirmation renders personalized state, notification toggle and list navigation', async () => {
  let x = setup({ modal: { step: 'confirm', list: 'interest', book }, count: 1 })
  let tree = x.Modal()
  let html = await renderHtml(tree)
  assert.match(html, /Listo.*Ana/)
  assert.match(html, /Ya son.*1 lector/)
  assert.match(html, /href="\/account\/import-interest"/)
  const checkbox = visit(tree, node => node.type === 'input')[0]
  checkbox.props.onChange({ target: { checked: false } })
  assert.ok(x.calls.some(call => call[0] === 'notify' && call[1] === 'p1' && call[2] === false))
  for (const node of visit(tree, node => (node.type === 'button' || node.type === 'a') && typeof node.props.onClick === 'function')) node.props.onClick()
  assert.ok(x.calls.filter(call => call[0] === 'close').length >= 2)

  x = setup({ modal: { step: 'confirm', list: 'interest', book }, count: null, customerName: '', interested: false, modalError: 'No disponible' })
  html = (await renderHtml(x.Modal())).replaceAll('<!-- -->', '')
  assert.match(html, /Listo\./)
  assert.match(html, /No disponible/)
  assert.doesNotMatch(html, /Avisarme por correo/)
  assert.doesNotMatch(html, /Ya son/)
})

if (applicable) test('wish modal returns nothing when no operation is active', () => {
  const x = setup({ modal: null })
  assert.equal(x.Modal(), null)
})
