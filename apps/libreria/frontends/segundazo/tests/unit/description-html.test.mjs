import assert from "node:assert/strict"
import test from "node:test"
import { createLoader } from "../support/load.mjs"
const { descriptionHtml } = createLoader()("modules/literaria/lib/description-html.ts")

test("preserves paragraphs and editorial emphasis", () => {
  const html = '<p>Una <em>novela</em>.</p><p><strong>Segundo</strong> párrafo.<br>Fin.</p>'
  assert.equal(descriptionHtml(html), html.replace("<br>", "<br />"))
})
test("removes active content, attributes and embedded media", () => {
  assert.equal(descriptionHtml('<script>alert(1)</script><p onclick="alert(1)" style="color:red">Texto<img src=x onerror="alert(1)"></p><iframe src="https://example.org"></iframe>'), '<p>Texto</p>')
  assert.equal(descriptionHtml('<a href="javascript:alert(1)">Enlace</a>'), 'Enlace')
})
test("retains plain text, entities and lists", () => {
  assert.equal(descriptionHtml('Texto &amp; más\nOtro párrafo'), 'Texto &amp; más\nOtro párrafo')
  assert.equal(descriptionHtml('<ul><li>Uno</li><li>Dos</li></ul>'), '<ul><li>Uno</li><li>Dos</li></ul>')
})
