import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const walk = (node, predicate) => {
  if (Array.isArray(node)) return node.map(child => walk(child, predicate)).find(Boolean)
  if (!React.isValidElement(node)) return null
  if (predicate(node)) return node
  return walk(node.props.children, predicate)
}

test('billing address hydrates Colombian fields and records controlled changes', async () => {
  const writes = []
  const BillingAddress = createLoader({
    react: { ...React, useState: initial => [initial, value => writes.push(value)] },
    '@modules/common/components/input': { __esModule: true, default: props => h('input', props) },
  })('modules/checkout/components/billing_address/index.tsx').default
  const cart = { billing_address: { first_name: 'Ana', last_name: 'Ríos', address_1: 'Calle 1', company: 'Letras', postal_code: '110111', city: 'Bogotá', province: 'DC', phone: '3001' } }
  const tree = BillingAddress({ cart })
  const html = await renderHtml(tree)
  assert.match(html, /value="Ana"/)
  assert.match(html, /value="Colombia"/)
  assert.match(html, /name="billing_address.country_code" value="co"/)
  assert.equal((html.match(/data-testid="billing-/g) || []).length, 8)
  const city = walk(tree, node => node.props.name === 'billing_address.city')
  city.props.onChange({ target: { name: 'billing_address.city', value: 'Cali' } })
  assert.equal(writes[0]['billing_address.city'], 'Cali')
  assert.equal(writes[0]['billing_address.first_name'], 'Ana')

  const blank = await renderHtml(h(BillingAddress, { cart: null }))
  assert.match(blank, /name="billing_address.first_name"[^>]*value=""/)
  assert.match(blank, /value="Colombia"/)
})

const modalSetup = close => {
  const Transition = ({ show, children }) => show ? h('section', null, children) : null
  Transition.Child = ({ children }) => h(React.Fragment, null, children)
  const Dialog = ({ children, onClose, ...props }) => h('dialog', { ...props, onClick: onClose }, children)
  Dialog.Panel = props => h('article', props)
  Dialog.Title = props => h('h2', props)
  Dialog.Description = props => h('p', props)
  return createLoader({
    '@headlessui/react': { Dialog, Transition },
    '@modules/common/components/ui': { clx: (...values) => values.flatMap(value => typeof value === 'string' ? [value] : Object.entries(value || {}).filter(([, active]) => active).map(([key]) => key)).join(' ') },
    '@lib/context/modal-context': { ModalProvider: ({ children }) => h(React.Fragment, null, children), useModal: () => ({ close }) },
    '@modules/common/icons/x': { __esModule: true, default: ({ size }) => h('i', null, `x${size}`) },
  })('modules/common/components/modal/index.tsx').default
}

test('modal renders every size, search styling and compound sections with close wiring', async () => {
  const calls = []
  const Modal = modalSetup(() => calls.push('close'))
  for (const [size, expected] of [['small', 'max-w-md'], ['medium', 'max-w-xl'], ['large', 'max-w-3xl']]) {
    const html = await renderHtml(h(Modal, { isOpen: true, close: () => {}, size, 'data-testid': `modal-${size}` }, h('b', null, size)))
    assert.match(html, new RegExp(expected))
    assert.match(html, new RegExp(`modal-${size}`))
    assert.match(html, /bg-white/)
  }
  const search = await renderHtml(h(Modal, { isOpen: true, close: () => {}, search: true }, 'buscar'))
  assert.match(search, /items-start/)
  assert.match(search, /bg-transparent/)
  assert.equal(await renderHtml(h(Modal, { isOpen: false, close: () => {} }, 'oculto')), '')

  const title = Modal.Title({ children: 'Título' })
  const closeButton = walk(title, node => node.type === 'button')
  closeButton.props.onClick()
  assert.deepEqual(calls, ['close'])
  assert.match(await renderHtml(title), /Título/)
  assert.match(await renderHtml(h(Modal.Description, null, 'detalle')), /detalle/)
  assert.match(await renderHtml(h(Modal.Body, null, 'cuerpo')), /cuerpo/)
  assert.match(await renderHtml(h(Modal.Footer, null, 'acciones')), /acciones/)
})

const productTabs = () => {
  const Accordion = ({ children }) => h('section', null, children)
  Accordion.Item = ({ title, children, value }) => h('article', { 'data-value': value }, h('h3', null, title), children)
  const icon = ({}) => h('i', null, 'icon')
  return createLoader({
    './accordion': { __esModule: true, default: Accordion },
    '@modules/common/icons/back': { __esModule: true, default: icon },
    '@modules/common/icons/fast-delivery': { __esModule: true, default: icon },
    '@modules/common/icons/refresh': { __esModule: true, default: icon },
  })('modules/products/components/product-tabs/index.tsx').default
}

test('product tabs show known specifications and safe placeholders plus delivery policy', async () => {
  const ProductTabs = productTabs()
  const complete = await renderHtml(h(ProductTabs, { product: { material: 'Papel', origin_country: 'CO', type: { value: 'Libro' }, weight: 320, length: 20, width: 14, height: 3 } }))
  for (const text of ['Información del producto', 'Envíos y devoluciones', 'Papel', 'CO', 'Libro', '320 g', '20L x 14W x 3H', 'Cambios sencillos', 'Devoluciones']) assert.match(complete, new RegExp(text))
  const missing = await renderHtml(h(ProductTabs, { product: {} }))
  assert.equal((missing.match(/<p>-<\/p>/g) || []).length, 5)
  assert.match(missing, /plazo de entrega indicado/)
})

const paginationSetup = ({ pathname = '/co/store', query = 'sort=title' } = {}) => {
  const pushes = []
  const Pagination = createLoader({
    'next/navigation': { useRouter: () => ({ push: value => pushes.push(value) }), usePathname: () => pathname, useSearchParams: () => new URLSearchParams(query) },
    '@modules/common/components/ui': { clx: (...values) => values.flatMap(value => typeof value === 'string' ? [value] : Object.entries(value || {}).filter(([, active]) => active).map(([key]) => key)).join(' ') },
  })('modules/store/components/pagination/index.tsx').Pagination
  return { Pagination, pushes }
}

test('pagination renders compact, leading, middle and trailing windows and preserves queries', async () => {
  for (const [page, total, labels, ellipses] of [[2, 4, ['1', '2', '3', '4'], 0], [2, 10, ['1', '2', '3', '4', '5', '10'], 1], [6, 10, ['1', '5', '6', '7', '10'], 2], [9, 10, ['1', '6', '7', '8', '9', '10'], 1]]) {
    const x = paginationSetup()
    const tree = x.Pagination({ page, totalPages: total, 'data-testid': 'pages' })
    const html = await renderHtml(tree)
    assert.match(html, /data-testid="pages"/)
    for (const label of labels) assert.match(html, new RegExp(`>${label}<`))
    assert.equal((html.match(/\.\.\./g) || []).length, ellipses)
    const target = walk(tree, node => node.type === 'button' && String(node.props.children) === labels[0])
    target.props.onClick()
    assert.deepEqual(x.pushes, ['/co/store?sort=title&page=1'])
    const current = walk(tree, node => node.type === 'button' && node.props.children === page)
    assert.equal(current.props.disabled, true)
  }
})
