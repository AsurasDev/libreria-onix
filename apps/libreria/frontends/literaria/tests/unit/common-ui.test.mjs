import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, renderHtml } from '../support/load.mjs'

const h = React.createElement
const ui = createLoader()('modules/common/components/ui/index.tsx')

test('common UI primitives render semantic elements, variants, labels and loading state', async () => {
  const colors = ['green', 'red', 'blue', 'orange', 'grey', 'purple']
  const variants = ['primary', 'secondary', 'transparent']
  const sizes = ['small', 'medium', 'large']
  const html = await renderHtml(h(React.Fragment, null,
    h(ui.Text, { as: 'span', className: 'copy' }, 'Text'),
    ...['h1', 'h2', 'h3'].map(level => h(ui.Heading, { level, key: level }, level)),
    ...variants.flatMap(variant => sizes.map(size => h(ui.Button, { variant, size, key: variant + size }, variant + size))),
    h(ui.Button, { isLoading: true }, 'ignored'),
    h(ui.Container, { className: 'box' }, 'Container'),
    ...colors.map(color => h(ui.Badge, { color, key: color }, color)),
    h(ui.IconBadge, null, 'I'), h(ui.IconButton, { 'aria-label': 'icon' }, '×'),
    h(ui.Label, { htmlFor: 'plain' }, 'Plain'),
    h(ui.Input, { id: 'plain', label: 'Input label', defaultValue: 'value' }),
    h(ui.Input, { id: 'unlabelled' }),
    h(ui.RadioGroup, null,
      h(ui.RadioGroup.Item, { id: 'r1', name: 'choice', label: 'One', defaultChecked: true }),
      h(ui.RadioGroup.Item, { id: 'r2', name: 'choice' })),
    h(ui.Checkbox, { id: 'c1', label: 'Checked', defaultChecked: true }),
    h(ui.Checkbox, { id: 'c2' }),
  ))
  assert.match(html, /<span[^>]*>Text<\/span>/)
  assert.match(html, /<h1/); assert.match(html, /<h2/); assert.match(html, /<h3/)
  assert.match(html, /disabled=""[^>]*>Cargando…/)
  for (const color of colors) assert.match(html, new RegExp(`>${color}<`))
  assert.match(html, /Input label/); assert.match(html, /type="radio"/); assert.match(html, /type="checkbox"/)
  assert.equal(ui.clx('a', false, 'b'), 'a b')
})

test('table compound components render a complete accessible table', async () => {
  const html = await renderHtml(h(ui.Table, { className: 'inventory' },
    h(ui.Table.Header, null, h(ui.Table.Row, null, h(ui.Table.Head, null, 'Book'), h(ui.Table.HeaderCell, null, 'Stock'))),
    h(ui.Table.Body, null, h(ui.Table.Row, null, h(ui.Table.Cell, null, 'Rayuela'), h(ui.Table.Cell, null, '2'))),
  ))
  assert.match(html, /<table/); assert.match(html, /<thead/); assert.match(html, /<tbody/)
  assert.equal((html.match(/<th[ >]/g) || []).length, 2)
  assert.equal((html.match(/<td/g) || []).length, 2)
})
