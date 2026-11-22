import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const visit = (node, predicate, out = []) => {
  if (Array.isArray(node)) { for (const child of node) visit(child, predicate, out); return out }
  if (!React.isValidElement(node)) return out
  if (typeof node.type === 'function') return visit(node.type(node.props), predicate, out)
  if (predicate(node)) out.push(node)
  visit(node.props.children, predicate, out)
  return out
}

const setup = ({ open = true, languageOpen = false } = {}) => {
  const calls = []
  const close = () => calls.push('close-menu')
  const Popover = ({ children, ...props }) => h('section', props, children({ open, close }))
  Popover.Button = props => h('button', props)
  const PopoverPanel = props => h('aside', props)
  const Transition = ({ show, children }) => show ? h(React.Fragment, null, children) : null
  const SideMenu = createLoader({
    '@lib/store-brand': { storeName: 'Librería Prueba' },
    '@headlessui/react': { Popover, PopoverPanel, Transition },
    '@lib/hooks/use-toggle-state': { __esModule: true, default: () => ({ state: languageOpen, open: () => calls.push('open-language'), close: () => calls.push('close-language') }) },
    '@medusajs/icons': { ArrowRightMini: props => h('i', { ...props, 'data-icon': 'arrow' }), XMark: () => h('i', null, 'x') },
    '@modules/common/components/localized-client-link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
    '@modules/common/components/ui': { Text: props => h('span', props), clx: (...values) => values.filter(Boolean).join(' ') },
    '../language-select': { __esModule: true, default: ({ locales, currentLocale }) => h('select', { 'data-locales': locales.length, value: currentLocale, readOnly: true }, h('option', null, currentLocale)) },
  })('modules/layout/components/side-menu/index.tsx').default
  return { SideMenu, calls }
}

test('open side menu renders every destination, locale chooser, backdrop and close interactions', async () => {
  const x = setup({ languageOpen: true })
  const tree = h(x.SideMenu, { locales: [{ code: 'es' }, { code: 'en' }], currentLocale: 'es' })
  const html = await renderHtml(tree)
  for (const [name, href] of [['Inicio', '/'], ['Tienda', '/coleccion/todos'], ['Cuenta', '/account'], ['Bolsa', '/bolsa']]) {
    assert.match(html, new RegExp(`href="${href.replace('/', '\\/')}"`))
    assert.match(html, new RegExp(name))
  }
  assert.match(html, /data-locales="2"/)
  assert.match(html, /-rotate-90/)
  assert.match(html, /Envíos en Colombia · COP/)
  assert.match(html, /©/)
  assert.match(html, new RegExp(String(new Date().getFullYear())))
  assert.match(html, /Librería Prueba/)
  const expanded = x.SideMenu({ locales: [{ code: 'es' }], currentLocale: 'es' })
  for (const node of visit(expanded, node => typeof node.props.onClick === 'function')) node.props.onClick()
  const localeRegion = visit(expanded, node => typeof node.props.onMouseEnter === 'function')[0]
  localeRegion.props.onMouseEnter(); localeRegion.props.onMouseLeave()
  assert.ok(x.calls.filter(value => value === 'close-menu').length >= 6)
  assert.ok(x.calls.includes('open-language') && x.calls.includes('close-language'))
})

test('closed side menu and absent locales omit overlay and language selector', async () => {
  const x = setup({ open: false })
  const html = await renderHtml(h(x.SideMenu, { locales: null, currentLocale: null }))
  assert.match(html, /Menú/)
  assert.doesNotMatch(html, /nav-menu-popup/)
  assert.doesNotMatch(html, /side-menu-backdrop/)
  assert.doesNotMatch(html, /<select/)
})
