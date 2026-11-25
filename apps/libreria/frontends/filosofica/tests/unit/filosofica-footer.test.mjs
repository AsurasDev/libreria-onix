import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, nextMocks, renderHtml } from '../support/load.mjs'

const h = React.createElement
const loadFooter = (pathname, file = 'modules/literaria/components/Footer.tsx') => createLoader({
  ...nextMocks,
  'next/navigation': { ...nextMocks['next/navigation'], usePathname: () => pathname },
})(file).default

test('#64: the home footer opens with the universal search, without explanatory texts', async () => {
  const html = await renderHtml(h(loadFooter('/')))
  assert.match(html, /<footer class="footer fi fi-footer"><div class="footer-find fi-find">/)
  assert.match(html, /aria-label="Abrir buscador"/)
  assert.match(html, /<em>Platón…<\/em>/)
  for (const chip of ['Platón', 'Nietzsche', 'Arendt', 'ética', 'razón', 'liberación', 'estética', 'antigua']) {
    assert.match(html, new RegExp(`<button type="button">${chip}</button>`), chip)
  }
  for (const gone of ['Buscador', 'nuestro catálogo', '⌘', 'kbd', 'Búsquedas frecuentes', 'footer-find__eyebrow', 'footer-find__note']) {
    assert.ok(!html.includes(gone), gone)
  }
})

test('#64: the footer keeps the store columns and data, not the prototype ones', async () => {
  for (const pathname of ['/', '/coleccion/todos']) {
    const html = await renderHtml(h(loadFooter(pathname)))
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map(m => m[1])
    assert.deepEqual(hrefs, ['/coleccion/todos', '/#colecciones', '/autor', '/editorial', '/bolsa'])
    for (const kept of ['Tienda', 'Oficinas', 'Calle 130C # 59D 75 Torre 2 Apto 208', 'Bogotá, Colombia', 'Atención con cita previa',
      'Librería exclusivamente online', '© Leviathan SAS · 2018—2026', 'Tienda potenciada por Medusa · Pagos por PSE, Nequi y tarjeta']) {
      assert.ok(html.includes(kept), kept)
    }
    for (const gone of ['Jumpseller', 'hola@filosofica.co', 'mailto:', 'Filosófica SAS', 'Síguenos', 'Instagram', 'Ayuda', 'Lun–Vie']) {
      assert.ok(!html.includes(gone), gone)
    }
    assert.equal(html.includes('footer-find'), pathname === '/', `search only on the home (${pathname})`)
  }
})

test('#64: the layout and the status pages get the Filosófica footer', () => {
  const viaLiteraria = createLoader(nextMocks)
  const a = viaLiteraria('modules/literaria/components/Footer.tsx').default
  const b = viaLiteraria('modules/filosofica/components/Footer.tsx').default
  assert.equal(a, b)
})
