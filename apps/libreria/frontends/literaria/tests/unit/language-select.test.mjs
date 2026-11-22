import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement

const setup = ({ pending = false, current, throwIntl = false } = {}) => {
  const changes = [], writes = [], updates = [], closes = [], refreshes = [], transitions = []
  const Listbox = ({ children, onChange, ...props }) => { changes.push(onChange); return h('div', props, children) }
  const Box = ({ children, static: _static, ...props }) => h('div', props, children)
  const mocks = {
    react: { ...React, useState: initial => [current === undefined ? initial : current, value => writes.push(value)], useTransition: () => [pending, fn => { const promise = fn(); transitions.push(promise) }], useMemo: fn => fn(), useEffect: fn => fn() },
    '@headlessui/react': { Listbox, ListboxButton: ({ children, ...props }) => h('button', props, children), ListboxOption: Box, ListboxOptions: Box, Transition: ({ children }) => h(React.Fragment, null, children) },
    'next/navigation': { useRouter: () => ({ refresh: () => refreshes.push('refresh') }) },
    'react-country-flag': { __esModule: true, default: ({ countryCode }) => h('i', null, `flag-${countryCode}`) },
    '@lib/data/locale-actions': { updateLocale: async code => updates.push(code) },
  }
  const previousLocale = Intl.Locale, previousDisplay = Intl.DisplayNames
  if (throwIntl) {
    Intl.Locale = class { constructor() { throw new Error('unsupported') } }
    Intl.DisplayNames = class { constructor() { throw new Error('unsupported') } }
  }
  try {
    const LanguageSelect = createLoader(mocks)('modules/layout/components/language-select/index.tsx').default
    return { LanguageSelect, changes, writes, updates, closes, refreshes, transitions, restore: () => { Intl.Locale = previousLocale; Intl.DisplayNames = previousDisplay } }
  } catch (error) {
    Intl.Locale = previousLocale; Intl.DisplayNames = previousDisplay; throw error
  }
}

test('language picker localizes options, derives flags and persists a selection', async () => {
  const x = setup({ current: { code: 'es-CO', name: 'Español', localizedName: 'español', countryCode: 'CO' } })
  const html = await renderHtml(h(x.LanguageSelect, { toggleState: { state: true, close: () => x.closes.push('close') }, locales: [{ code: 'es-CO', name: 'Español' }, { code: 'en', name: 'English' }], currentLocale: 'es-CO' }))
  assert.match(html, /Idioma:/)
  assert.match(html, /flag-CO/)
  assert.match(html, /Predeterminado/)
  assert.match(html, /flag-US/)
  x.changes[0]({ code: 'en', name: 'English', localizedName: 'inglés', countryCode: 'US' })
  await Promise.all(x.transitions)
  assert.deepEqual(x.updates, ['en'])
  assert.deepEqual(x.closes, ['close'])
  assert.deepEqual(x.refreshes, ['refresh'])
})

test('language picker covers pending, default, unknown and Intl fallback states', async () => {
  let x = setup({ pending: true, current: { code: '', name: 'Predeterminado', localizedName: 'Predeterminado', countryCode: '' } })
  let html = await renderHtml(h(x.LanguageSelect, { toggleState: { state: false, close() {} }, locales: [], currentLocale: null }))
  assert.match(html, />\.\.\.</)
  x = setup({ current: { code: 'xx_YY', name: 'Fallback', localizedName: 'Fallback', countryCode: 'YY' }, throwIntl: true })
  try {
    html = await renderHtml(h(x.LanguageSelect, { toggleState: { state: true, close() {} }, locales: [{ code: 'xx_YY', name: 'Fallback' }, { code: 'zz', name: 'Zed' }], currentLocale: 'missing' }))
    assert.match(html, /Fallback/)
    assert.match(html, /flag-YY/)
    assert.match(html, /Zed/)
    assert.ok(x.writes.some(value => value?.code === ''))
  } finally { x.restore() }
})
