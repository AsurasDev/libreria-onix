import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'

const { createLoader } = await import(`file://${process.cwd()}/tests/support/load.mjs`)
const noop = () => null
const component = Object.assign(noop, { Title: noop, Body: noop, Footer: noop, Option: noop, StripeCardContainer: noop })
const ui = { Button: noop, Container: noop, Heading: noop, Label: noop, Text: noop, clx: (...values) => values.filter(Boolean).join(' ') }
const mocks = {
  react: { __esModule: true, default: React, ...React },
  '@headlessui/react': { Dialog: noop, Listbox: component, Radio: noop, RadioGroup: component, Transition: noop },
  '@lib/constants': { isManual: () => false, isStripeLike: () => false, paymentInfoMap: {} },
  '@lib/config': { sdk: { client: {}, store: {} } },
  '@lib/context/modal-context': { ModalProvider: noop, useModal: () => ({ close: noop }) },
  '@lib/data/cart': { initiatePaymentSession: async () => {}, placeOrder: async () => {} },
  '@lib/data/customer': { addCustomerAddress: async () => ({}), deleteCustomerAddress: async () => {}, updateCustomer: async () => ({}), updateCustomerAddress: async () => ({}) },
  '@lib/data/cookies': {}, '@lib/data/fulfillment': {}, '@lib/data/products': {}, '@lib/data/regions': {}, '@lib/data/wishlist': {},
  '@lib/hooks/use-toggle-state': { __esModule: true, default: noop },
  '@lib/util/compare-addresses': { __esModule: true, default: () => false },
  '@medusajs/icons': { CheckCircleSolid: noop, ChevronUpDown: noop, CreditCard: noop, PencilSquare: noop, Trash: noop, XMark: noop },
  '@modules/account/components/account-info': noop,
  '@modules/checkout/components/country-select': noop, '@modules/checkout/components/error-message': noop,
  '@modules/checkout/components/payment-container': component, '@modules/checkout/components/submit-button': { SubmitButton: noop },
  '@modules/common/components/checkbox': noop, '@modules/common/components/input': noop, '@modules/common/components/modal': component,
  '@modules/common/components/radio': noop, '@modules/common/components/ui': ui,
  '@modules/common/icons/eye': noop, '@modules/common/icons/eye-off': noop, '@modules/common/icons/spinner': noop,
  '@modules/common/components/localized-client-link': noop,
  '@modules/literaria/components/BookRow': noop, '@modules/literaria/components/Cover': noop,
  '@modules/literaria/components/FooterSearch': noop, '@modules/literaria/components/ImageSlot': noop,
  '@modules/literaria/components/SearchOverlay': noop, '@modules/literaria/components/Shell': noop,
  '@modules/literaria/components/WishModal': noop, '@modules/literaria/lib/book-adapter': {},
  '@modules/literaria/lib/book-url': {}, '@modules/literaria/lib/wishlist-store': {},
  '@modules/products/components/product-actions': noop, '@modules/products/components/product-actions/mobile-actions': noop,
  '@modules/products/components/product-preview': noop, '@modules/products/components/product-tabs': noop,
  '@modules/skeletons/components/skeleton-card-details': noop,
  '@stripe/react-stripe-js': { CardElement: noop, useElements: () => null, useStripe: () => null },
  '../account-info': noop, '../address-select': noop, '../error-message': noop, '../payment-test': noop,
  '../payment-wrapper/stripe-wrapper': { StripeContext: React.createContext(false) }, './tweaks.css': {},
  './catalog-client.mjs': { fetchCatalogBatch: async () => ({ products: [], count: 0 }) },
  lodash: { mapKeys: value => value }, 'next/cache': { revalidateTag: noop },
  'next/headers': { cookies: async () => ({}) }, 'next/link': noop,
  'next/font/google': {
    Bricolage_Grotesque: () => ({ variable: '--bricolage' }), JetBrains_Mono: () => ({ variable: '--jetbrains' }),
    Newsreader: () => ({ variable: '--newsreader' }),
  },
  'next/navigation': { usePathname: () => '/', useRouter: () => ({ push: noop }), useSearchParams: () => new URLSearchParams() },
  'server-only': {},
}

test('checkout and account boundaries accept the module shapes supplied by Next', () => {
  const modules = [
    'modules/checkout/components/shipping-address/index.tsx', 'modules/checkout/components/payment-button/index.tsx',
    'modules/checkout/components/payment/index.tsx', 'modules/account/components/address-card/edit-address-modal.tsx',
    'modules/account/components/profile-email/index.tsx', 'modules/account/components/profile-name/index.tsx',
    'modules/account/components/profile-phone/index.tsx', 'modules/account/components/profile-billing-address/index.tsx',
    'modules/checkout/components/billing_address/index.tsx', 'modules/checkout/components/payment-container/index.tsx',
    'modules/common/components/input/index.tsx', 'modules/common/components/modal/index.tsx',
  ]
  for (const name of modules) assert.ok(createLoader(mocks)(name).default, name)
})

test('high-branch Segundazo UI boundaries load with production import interop', () => {
  const modules = [
    'modules/literaria/lib/wishlist-store.tsx', 'modules/literaria/templates/search/SearchView.tsx',
    'modules/literaria/templates/collection/CollectionView.tsx', 'modules/literaria/components/SearchOverlay.tsx',
    'modules/products/components/product-actions/mobile-actions.tsx', 'modules/literaria/components/Shell.tsx',
    'modules/products/components/product-tabs/accordion.tsx', 'modules/products/templates/index.tsx',
    'modules/literaria/components/TweaksPanel.tsx', 'modules/shipping/components/free-shipping-price-nudge/index.tsx',
    'modules/literaria/lib/use-modal.ts', 'modules/products/components/product-actions/index.tsx',
    'modules/layout/components/cart-dropdown/index.tsx', 'lib/context/modal-context.tsx',
    'modules/checkout/components/shipping/index.tsx', 'modules/literaria/components/FooterSearch.tsx',
    'modules/literaria/components/ImportPriceReference.tsx', 'modules/literaria/templates/account/OrderCard.tsx',
    'modules/literaria/templates/pdp/AddToCart.tsx', 'modules/layout/components/language-select/index.tsx',
    'modules/order/components/items/index.tsx', 'modules/checkout/components/addresses/index.tsx',
    'modules/common/components/cart-totals/index.tsx', 'modules/layout/templates/footer/index.tsx',
    'modules/literaria/components/SaveButton.tsx', 'modules/literaria/templates/account/AccountSaved.tsx',
    'modules/literaria/templates/home/Collections.tsx', 'modules/order/components/transfer-actions/index.tsx',
    'modules/account/templates/account-layout.tsx', 'modules/cart/templates/items.tsx',
    'modules/checkout/components/country-select/index.tsx', 'modules/checkout/components/review/index.tsx',
    'modules/layout/components/side-menu/index.tsx', 'modules/literaria/components/BookRow.tsx',
    'modules/literaria/components/CoverArtwork.tsx', 'modules/literaria/components/Footer.tsx',
    'modules/literaria/components/ImageSlot.tsx', 'modules/literaria/components/Marquee.tsx',
    'modules/literaria/components/Nav.tsx', 'modules/literaria/components/StatusPage.tsx',
    'modules/literaria/components/Toast.tsx', 'modules/literaria/components/WishModal.tsx',
    'modules/literaria/templates/home/Featured.tsx',
  ]
  for (const name of modules) {
    const loaded = createLoader(mocks)(name)
    assert.ok(loaded && Object.keys(loaded).length > 0, name)
  }
})

test('default imports also accept the opposite CommonJS/ESM wrapper shape', () => {
  const esmDefault = value => ({ __esModule: true, default: value })
  const alternate = {
    ...mocks,
    react: { ...React },
    'next/link': esmDefault(noop),
    '@modules/common/components/checkbox': esmDefault(noop),
    '@modules/common/components/input': esmDefault(noop),
    '@modules/common/components/radio': esmDefault(noop),
    '@modules/common/icons/eye': esmDefault(noop),
    '@modules/common/icons/eye-off': esmDefault(noop),
    '@modules/common/icons/spinner': esmDefault(noop),
    '@modules/common/components/localized-client-link': esmDefault(noop),
    '@modules/literaria/components/BookRow': esmDefault(noop),
    '@modules/literaria/components/Cover': esmDefault(noop),
    '@modules/literaria/components/FooterSearch': esmDefault(noop),
    '@modules/literaria/components/ImageSlot': esmDefault(noop),
    '@modules/literaria/components/SearchOverlay': esmDefault(noop),
    '@modules/literaria/components/Shell': esmDefault(noop),
    '@modules/literaria/components/WishModal': esmDefault(noop),
    '@modules/products/components/product-actions': esmDefault(noop),
    '@modules/products/components/product-actions/mobile-actions': esmDefault(noop),
    '@modules/products/components/product-preview': esmDefault(noop),
    '@modules/products/components/product-tabs': esmDefault(noop),
    '@modules/skeletons/components/skeleton-card-details': esmDefault(noop),
    '../account-info': esmDefault(noop), '../address-select': esmDefault(noop), '../error-message': esmDefault(noop),
  }
  const modules = [
    'modules/checkout/components/shipping-address/index.tsx', 'modules/checkout/components/payment-button/index.tsx',
    'modules/account/components/address-card/edit-address-modal.tsx', 'modules/account/components/profile-email/index.tsx',
    'modules/account/components/profile-name/index.tsx', 'modules/account/components/profile-phone/index.tsx',
    'modules/account/components/profile-billing-address/index.tsx', 'modules/checkout/components/billing_address/index.tsx',
    'modules/common/components/input/index.tsx', 'modules/literaria/templates/search/SearchView.tsx',
    'modules/literaria/templates/collection/CollectionView.tsx', 'modules/literaria/components/SearchOverlay.tsx',
    'modules/products/components/product-actions/mobile-actions.tsx', 'modules/literaria/components/Shell.tsx',
    'modules/products/components/product-tabs/accordion.tsx', 'modules/products/templates/index.tsx',
    'modules/literaria/components/TweaksPanel.tsx', 'modules/shipping/components/free-shipping-price-nudge/index.tsx',
    'modules/products/components/product-actions/index.tsx', 'modules/layout/components/cart-dropdown/index.tsx',
    'modules/checkout/components/shipping/index.tsx', 'modules/literaria/components/FooterSearch.tsx',
    'modules/literaria/templates/account/OrderCard.tsx', 'modules/literaria/templates/pdp/AddToCart.tsx',
  ]
  for (const name of modules) assert.ok(createLoader(alternate)(name), name)
})

