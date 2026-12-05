import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement
const reportsBagErrors = process.cwd().endsWith('/literaria')

const books = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, slug: `b${i}`, title: `Libro ${i}`, genre: i % 2 ? 'Ensayo' : 'Ficción' }))

test('home catalog covers densities, supplied/fallback counts and interactive genre filters', async () => {
  for (const [density, expected] of [['amplio', 6], ['comfy', 8], ['denso', 10]]) {
    for (const filter of ['Todo', 'Ficción']) {
      const writes = []
      const Catalog = createLoader({
        react: { ...React, useState: () => [filter, value => writes.push(value)], useMemo: fn => fn() },
        'next/link': { __esModule: true, default: ({ href, children, ...props }) => h('a', { href, ...props }, children) },
        '../../components/BookRow': { __esModule: true, default: ({ book }) => h('article', { 'data-book': book.id }, book.title) },
      })('modules/literaria/templates/home/Catalog.tsx').default
      const tree = Catalog({ books, density, counts: filter === 'Todo' ? { Todo: 99, Ficción: 40 } : undefined })
      const html = await renderHtml(tree)
      const rendered = (html.match(/data-book=/g) || []).length
      assert.equal(rendered, filter === 'Todo' ? expected : Math.min(5, expected))
      if (filter === 'Todo') assert.match(html, /99/)
      assert.match(html, /href="\/coleccion\/todos"/)
      const click = node => { if (Array.isArray(node)) return node.forEach(click); if (!React.isValidElement(node)) return; if (node.props.onClick) node.props.onClick(); click(node.props.children) }
      click(tree); assert.ok(writes.includes('Ensayo') && writes.includes('Ficción'))
    }
  }
})

test('product template validates product and composes info, gallery, actions and recommendations', async () => {
  const notFound = () => { throw Error('NOT_FOUND') }
  const component = name => ({ __esModule: true, default: props => h('div', { 'data-component': name, 'data-id': props.product?.id ?? props.id, 'data-images': props.images?.length }) })
  const Template = createLoader({
    'next/navigation': { notFound },
    '@modules/products/components/image-gallery': component('gallery'), '@modules/products/components/product-actions': component('actions'),
    '@modules/products/components/product-onboarding-cta': component('onboarding'), '@modules/products/components/product-tabs': component('tabs'),
    '@modules/products/components/related-products': component('related'), '@modules/products/templates/product-info': component('info'),
    '@modules/skeletons/templates/skeleton-related-products': component('skeleton'), './product-actions-wrapper': component('wrapper'),
  })('modules/products/templates/index.tsx').default
  const html = await renderHtml(h(Template, { product: { id: 'p1' }, region: { id: 'reg' }, countryCode: 'co', images: [{ id: 'i1' }] }))
  for (const name of ['info', 'tabs', 'gallery', 'onboarding', 'wrapper', 'related']) assert.match(html, new RegExp(`data-component="${name}"`))
  assert.throws(() => Template({ product: null, region: {}, countryCode: 'co', images: [] }), /NOT_FOUND/)
  assert.throws(() => Template({ product: {}, region: {}, countryCode: 'co', images: [] }), /NOT_FOUND/)
})

test('thumbnail covers direct/fallback images, every size and placeholder sizing', async () => {
  const Thumbnail = createLoader({
    'next/image': { __esModule: true, default: ({ src, alt, fill: _fill, ...props }) => h('img', { src, alt, ...props }) },
    '@modules/common/components/ui': { Container: props => h('div', props), clx: (...args) => JSON.stringify(args) },
    '@modules/common/icons/placeholder-image': { __esModule: true, default: ({ size }) => h('i', { 'data-placeholder': size }) },
  })('modules/products/components/thumbnail/index.tsx').default
  for (const size of ['small', 'medium', 'large', 'full', 'square']) {
    let html = await renderHtml(h(Thumbnail, { thumbnail: '/thumb.jpg', images: [{ url: '/fallback.jpg' }], size, isFeatured: size === 'large', 'data-testid': size }))
    assert.match(html, /src="\/thumb.jpg"/); assert.match(html, /alt="Portada"/)
    html = await renderHtml(h(Thumbnail, { images: [{ url: '/fallback.jpg' }], size }))
    assert.match(html, /src="\/fallback.jpg"/)
    html = await renderHtml(h(Thumbnail, { size }))
    assert.match(html, new RegExp(`data-placeholder="${size === 'small' ? 16 : 24}"`))
  }
})

const relatedSetup = ({ region = { id: 'reg' }, products = [{ id: 'current' }, { id: 'p2' }] } = {}) => {
  const calls = []
  const Related = createLoader({
    '@lib/data/regions': { getRegion: async code => { calls.push(['region', code]); return region } },
    '@lib/data/products': { listProducts: async input => { calls.push(['products', input]); return { response: { products } } } },
    '../product-preview': { __esModule: true, default: ({ product, region: value }) => h('article', { 'data-product': product.id, 'data-region': value.id }) },
  })('modules/products/components/related-products/index.tsx').default
  return { Related, calls }
}

test('related products builds region/collection/tag filters and omits absent or self-only results', async () => {
  let x = relatedSetup()
  let tree = await x.Related({ product: { id: 'current', collection_id: 'col', tags: [{ id: 'tag1' }, {}] }, countryCode: 'co' })
  let html = await renderHtml(tree)
  assert.match(html, /data-product="p2"/); assert.doesNotMatch(html, /data-product="current"/)
  assert.deepEqual(x.calls[1][1].queryParams, { region_id: 'reg', collection_id: ['col'], tag_id: ['tag1'], is_giftcard: false })
  x = relatedSetup({ region: null }); assert.equal(await x.Related({ product: { id: 'p' }, countryCode: 'co' }), null)
  x = relatedSetup({ products: [{ id: 'current' }] }); assert.equal(await x.Related({ product: { id: 'current' }, countryCode: 'co' }), null)
  x = relatedSetup(); await x.Related({ product: { id: 'current' }, countryCode: 'co' })
  assert.deepEqual(x.calls[1][1].queryParams, { region_id: 'reg', is_giftcard: false })
})

test('bag controls update, delete, show pending copy and report action failures', async () => {
  for (const { pending, fail } of [{ pending: false, fail: false }, { pending: true, fail: true }]) {
    const calls = [], writes = [], tasks = []
    const mod = createLoader({
      react: { ...React, useTransition: () => [pending, fn => { const task = Promise.resolve().then(fn); tasks.push(task) }], useState: () => [fail ? 'Error previo' : null, value => writes.push(value)] },
      '@lib/data/cart': { deleteLineItem: async id => { calls.push(['delete', id]); if (fail) throw Error('x') }, updateLineItem: async value => { calls.push(['update', value]); if (fail) throw Error('x') } },
    })('modules/literaria/components/BagItemControls.tsx')
    let tree = mod.BagItemQty({ lineId: 'line', quantity: 1 })
    const clicks = []; const visit = node => { if (Array.isArray(node)) return node.forEach(visit); if (!React.isValidElement(node)) return; if (node.props.onClick) clicks.push(node.props.onClick); visit(node.props.children) }; visit(tree)
    clicks.forEach(fn => fn()); await Promise.allSettled(tasks)
    assert.ok(calls.some(([name]) => name === 'delete')); assert.ok(calls.some(([name]) => name === 'update'))
    if (fail) assert.equal(writes.some(value => String(value).startsWith('No pudimos')), reportsBagErrors)
    tree = mod.BagItemRemove({ lineId: 'line' }); const html = await renderHtml(tree)
    assert.match(html, pending ? /Quitando/ : /Quitar/)
    tree.props.onClick(); await Promise.allSettled(tasks); assert.ok(calls.filter(([name]) => name === 'delete').length >= 2)
  }
})

test('payment constants and editorial synopsis data expose all supported contracts', () => {
  const icons = { CreditCard: () => h('i', null, 'card') }
  const iconModule = label => ({ __esModule: true, default: () => h('i', null, label) })
  const constants = createLoader({ '@medusajs/icons': icons, '@modules/common/icons/bancontact': iconModule('bancontact'), '@modules/common/icons/ideal': iconModule('ideal'), '@modules/common/icons/paypal': iconModule('paypal') })('lib/constants.tsx')
  assert.equal(Object.keys(constants.paymentInfoMap).length, 7)
  assert.equal(constants.paymentInfoMap.pp_mercadopago_mercadopago.title, 'Mercado Pago')
  assert.equal(constants.isStripeLike('pp_stripe_stripe'), true); assert.equal(constants.isStripeLike('cash'), false)
  assert.equal(constants.isPaypal('pp_paypal_paypal'), true); assert.equal(constants.isManual('pp_system_default'), true)
  assert.ok(constants.noDivisionCurrencies.includes('jpy') && constants.noDivisionCurrencies.includes('xau'))
  const synopsis = createLoader({})('modules/literaria/data/synopses.ts')
  assert.ok(Object.keys(synopsis.SYNOPSES).length >= 20); assert.ok(Object.keys(synopsis.QUOTES).length >= 8)
  assert.match(synopsis.DEFAULT_SYN, /disponibilidad/); assert.match(synopsis.DEFAULT_QUOTE, /Literaria/)
})
