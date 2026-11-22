import assert from 'node:assert/strict'
import vm from 'node:vm'
import { pathToFileURL } from 'node:url'

const [, , loaderPath, fixturePath] = process.argv
if (!loaderPath || !fixturePath) throw new Error('usage: storefront_loader_guard.mjs LOADER FIXTURE')

const { compileForCoverage } = await import(pathToFileURL(loaderPath))
const { js, sourceMap } = compileForCoverage(fixturePath)

assert.doesNotMatch(js, /__import(?:Default|Star)/, 'generated import helpers create non-source branches')
const encodedMap = sourceMap.slice(sourceMap.indexOf(',') + 1)
const map = JSON.parse(Buffer.from(encodedMap, 'base64').toString('utf8'))
assert.deepEqual(map.sources, [fixturePath])
assert.match(map.sourcesContent[0], /enabled \? label : "off"/)

const module = { exports: {} }
const require = name => {
  assert.equal(name, 'coverage-loader-dependency')
  return { default: 'on' }
}
vm.runInThisContext(
  `(function (exports, require, module) {\n${js}\n})\n//# sourceMappingURL=${sourceMap}`,
  { filename: fixturePath }
)(module.exports, require, module)

assert.equal(module.exports.choose(true), 'on')
assert.equal(module.exports.choose(false), 'off')
