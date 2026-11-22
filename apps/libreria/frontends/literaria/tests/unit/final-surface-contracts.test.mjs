import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
const { createLoader, renderHtml } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const h = React.createElement
const link = ({ href, children, ...props }) => h('a', { href, ...props }, children)
const ui = { Button: ({ children, ...props }) => h('button', props, children), Container: ({ children, ...props }) => h('div', props, children), Text: ({ children, ...props }) => h('span', props, children), Heading: ({ children, ...props }) => h('h2', props, children), clx: (...args) => args.flatMap(x => typeof x === 'string' ? [x] : Object.entries(x || {}).filter(([,v]) => v).map(([k]) => k)).join(' ') }
const find = (node, type) => { if (!node || typeof node !== 'object') return; if (node.type === type) return node; let out; React.Children.forEach(node.props?.children, c => { out ||= find(c, type) }); return out }

test('payment providers use auth/cache, stable sorting and safe failure', async () => {
  const calls = []
  const setup = fail => createLoader({ '@lib/config': { sdk: { client: { fetch: async (...args) => { calls.push(args); if (fail) throw new Error('no'); return { payment_providers: [{ id: 'z' }, { id: 'a' }] } } } } }, './cookies': { getAuthHeaders: async () => ({ auth: 'x' }), getCacheOptions: async () => ({ tags: ['payment'] }) } })('lib/data/payment.ts').listCartPaymentMethods
  assert.deepEqual((await setup(false)('reg')).map(x => x.id), ['a', 'z']); assert.equal(calls[0][1].query.region_id, 'reg'); assert.equal(calls[0][1].cache, 'force-cache')
  assert.equal(await setup(true)('reg'), null)
})

test('submit button forwards form pending state, variants and defaults', async () => {
  for (const pending of [false, true]) {
    const Submit = createLoader({ 'react-dom': { useFormStatus: () => ({ pending }) }, '@modules/common/components/ui': ui })('modules/checkout/components/submit-button/index.tsx').SubmitButton
    let html = await renderHtml(h(Submit, { className: 'send', 'data-testid': 'submit' }, 'Enviar'))
    assert.match(html, /type="submit"/); assert.match(html, /Enviar/); assert.match(html, /data-testid="submit"/)
    html = await renderHtml(h(Submit, { variant: null, size: 'large' }, 'Otro')); assert.match(html, /Otro/)
  }
})

test('modal context exposes close through its provider and rejects missing providers', async () => {
  const mod = createLoader({})('lib/context/modal-context.tsx')
  assert.throws(() => mod.useModal(), /Invalid hook call|useModal must|useContext/)
  let captured
  const Child = () => { captured = mod.useModal(); return h('i', { 'data-child': true }) }
  const close = () => {}; const html = await renderHtml(h(mod.ModalProvider, { close }, h(Child)))
  assert.match(html, /data-child/); assert.equal(captured.close, close)
})

test('transfer request page forwards order identity and explanatory copy', async () => {
  const Page = createLoader({ '@modules/common/components/ui': ui, '@modules/order/components/transfer-actions': { __esModule: true, default: props => h('i', { 'data-id': props.id, 'data-token': props.token }) }, '@modules/order/components/transfer-image': { __esModule: true, default: () => h('i', { 'data-image': true }) } })('app/[countryCode]/(main)/order/[id]/transfer/[token]/page.tsx').default
  const html = await renderHtml(await Page({ params: { id: 'ord_1', token: 'tok' } })); assert.match(html, /Solicitud de transferencia/); assert.match(html, /data-id="ord_1"/); assert.match(html, /data-token="tok"/); assert.match(html, /conservar la titularidad/)
})

test('Mercado Pago return rejects invalid sessions and exposes recovery links', async () => {
  const writes = [], effects = []
  const Page = createLoader({
    react: { ...React, useState: initial => [initial, value => writes.push(value)], useEffect: fn => effects.push(fn) },
    'next/navigation': { useSearchParams: () => new URLSearchParams('session_id=bad'), useRouter: () => ({}) }, 'next/link': { __esModule: true, default: link },
  })('app/[countryCode]/(checkout)/checkout/mercadopago/page.tsx').default
  const tree = Page(); effects[0](); assert.deepEqual(writes, ['No encontramos la referencia de tu pago.'])
  const html = await renderHtml(tree); assert.match(html, /Tu pago/); assert.match(html, /href="\/account\/orders"/); assert.match(html, /href="\/checkout\?step=payment"/)
})

test('store page forwards awaited route and query parameters', async () => {
  const Page = createLoader({ '@modules/store/templates': { __esModule: true, default: props => h('main', { 'data-sort': props.sortBy, 'data-page': props.page, 'data-country': props.countryCode }) } })('app/[countryCode]/(main)/store/page.tsx')
  assert.equal(Page.metadata.title, 'Tienda'); const html = await renderHtml(await Page.default({ params: Promise.resolve({ countryCode: 'co' }), searchParams: Promise.resolve({ sortBy: 'price_asc', page: '3' }) })); assert.match(html, /data-sort="price_asc"/); assert.match(html, /data-page="3"/); assert.match(html, /data-country="co"/)
})

test('interactive link, confirmed order and starter hero preserve destinations and identity', async () => {
  let clicked = 0
  const loader = createLoader({ '@medusajs/icons': { ArrowUpRightMini: props => h('i', props), Github: () => h('i') }, '@modules/common/components/ui': ui, '../localized-client-link': { __esModule: true, default: link }, 'next/link': { __esModule: true, default: link } })
  const Interactive = loader('modules/common/components/interactive-link/index.tsx').default; let tree = Interactive({ href: '/all', onClick: () => clicked++, children: 'Todo' }); tree.props.onClick(); assert.equal(clicked, 1); let html = await renderHtml(tree); assert.match(html, /href="\/all"/); assert.match(html, /Todo/)
  const Confirmed = loader('modules/literaria/templates/order/OrderConfirmedView.tsx').OrderConfirmedView; html = (await renderHtml(h(Confirmed, { order: { email: 'a@b.co', display_id: 42 }, countryCode: 'co' }))).replaceAll('<!-- -->',''); assert.match(html, /a@b.co/); assert.match(html, /#42/); assert.match(html, /href="\/account"/)
  const Hero = loader('modules/home/components/hero/index.tsx').default; html = await renderHtml(h(Hero)); assert.match(html, /Ecommerce Starter Template/); assert.match(html, /github.com\/medusajs\/dtc-starter/)
})

test('product onboarding and order onboarding gate copy and actions', async () => {
  const Product = value => createLoader({ 'next/headers': { cookies: async () => ({ get: () => value === undefined ? undefined : { value } }) }, '@modules/common/components/ui': ui })('modules/products/components/product-onboarding-cta/index.tsx').default
  assert.equal(await Product('false')(), null); let html = await renderHtml(await Product('true')()); assert.match(html, /producto de prueba/); assert.match(html, /localhost:7001/)
  const calls = []; const Order = createLoader({ '@lib/data/onboarding': { resetOnboardingState: id => calls.push(id) }, '@modules/common/components/ui': ui })('modules/order/components/onboarding-cta/index.tsx').default
  const tree = Order({ orderId: 'ord' }); find(tree, ui.Button).props.onClick(); assert.deepEqual(calls, ['ord']); html = await renderHtml(tree); assert.match(html, /pedido de prueba/)
})

test('error page retries and preview prices cover absent, regular and sale values', async () => {
  let resets = 0
  const ErrorPage = createLoader({ './StatusPage': { __esModule: true, default: props => h('main', { 'data-standalone': props.standalone, 'data-title': props.title }, props.action) } })('modules/literaria/components/ErrorPage.tsx').default
  const tree = ErrorPage({ reset: () => resets++, standalone: true }); tree.props.action.props.onClick(); assert.equal(resets, 1); let html = await renderHtml(tree); assert.match(html, /data-title="Algo salió mal"/)
  const Price = createLoader({ '@modules/common/components/ui': ui })('modules/products/components/product-preview/price.tsx').default
  assert.equal(await Price({ price: null }), null); html = await renderHtml(await Price({ price: { price_type: 'regular', calculated_price: '$20' } })); assert.match(html, /\$20/); assert.doesNotMatch(html, /original-price/)
  html = await renderHtml(await Price({ price: { price_type: 'sale', calculated_price: '$10', original_price: '$20' } })); assert.match(html, /original-price/); assert.match(html, /text-ui-fg-interactive/)
})

test('intersection hook observes, updates and cleans up the target', () => {
  const writes = [], effects = [], calls = []
  const Old = globalThis.IntersectionObserver
  globalThis.IntersectionObserver = class { constructor(cb, options) { this.cb=cb; calls.push(['new', options]) } observe(el) { calls.push(['observe', el]); this.cb([{ isIntersecting: true }]) } unobserve(el) { calls.push(['unobserve', el]) } }
  try {
    const hook = createLoader({ react: { ...React, useState: initial => [initial, v => writes.push(v)], useEffect: fn => effects.push(fn) } })('lib/hooks/use-in-view.tsx').useIntersection
    assert.equal(hook({ current: null }, '5px'), false); assert.equal(effects.shift()(), undefined)
    const el = {}; assert.equal(hook({ current: el }, '10px'), false); const cleanup = effects.shift()(); cleanup(); assert.deepEqual(writes, [true]); assert.deepEqual(calls.map(x=>x[0]), ['new','observe','unobserve'])
  } finally { globalThis.IntersectionObserver = Old }
})

test('address book, address comparison and locale data cover complete and failed states', async () => {
  const loader = createLoader({ '../address-card/add-address': { __esModule: true, default: props => h('i', { 'data-add': props.addresses.length, 'data-region': props.region.id }) }, '../address-card/edit-address-modal': { __esModule: true, default: props => h('i', { 'data-edit': props.address.id }) } })
  const Book = loader('modules/account/components/address-book/index.tsx').default; let html = await renderHtml(h(Book, { customer: { addresses: [{ id: 'a' }, { id: 'b' }] }, region: { id: 'co' } })); assert.match(html, /data-add="2"/); assert.equal((html.match(/data-edit/g) || []).length, 2)
  const compare = loader('lib/util/compare-addresses.ts').default; const a={ first_name:'Ana', city:'Bogotá', metadata:1 }; assert.equal(compare(a,{...a,metadata:2}),true); assert.equal(compare(a,{...a,city:'Cali'}),false)
  const calls=[]; const setup=fail=>createLoader({ '@lib/config': { sdk:{client:{fetch:async (...args)=>{calls.push(args);if(fail)throw Error();return{locales:[{code:'es',name:'Español'}]}}}}}, './cookies':{getCacheOptions:async()=>({tags:['locales']})} })('lib/data/locales.ts').listLocales
  assert.equal((await setup(false)())[0].code,'es'); assert.equal(calls[0][1].cache,'force-cache'); assert.equal(await setup(true)(),null)
})

test('PayPal/chevron icons and quote carousel render alternate states', async () => {
  const loader=createLoader({}); for(const name of ['paypal','chevron-down']) { const Icon=loader(`modules/common/icons/${name}.tsx`).default; let html=await renderHtml(h(Icon));assert.match(html,/<svg/);html=await renderHtml(h(Icon,{size:25,color:'green'}));assert.match(html,/<svg/); if(name==='chevron-down'){assert.match(html,/width="25"/);assert.match(html,/green/)} }
  const effects=[], states=[0,false,false,false,true], writes=[];let index=0
  const Carousel=createLoader({react:{...React,useState:init=>{const i=index++;return[states[i]??init,v=>writes.push([i,v])]},useEffect:fn=>effects.push(fn)}})('modules/literaria/templates/home/QuoteCarousel.tsx').default
  let tree=Carousel({title:'Libro',quotes:[{id:'1',content:'Una cita'},{id:'2',content:'Otra'}]}); let html=(await renderHtml(tree)).replaceAll('<!-- -->','');assert.match(html,/Citas de Libro/);assert.match(html,/Una cita/);assert.match(html,/1 \/ 2/);find(tree,'button').props.onClick();assert.deepEqual(writes.slice(-2).map(x=>x[0]),[1,0])
  index=0; tree=Carousel({title:'Vacío',quotes:[]});assert.equal(tree,null)
})
