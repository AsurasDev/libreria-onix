// Minimal TS/TSX loader so storefront modules can be executed (and rendered to HTML)
// by `node --test` without a bundler. Project files are compiled on demand; Next.js
// runtime modules are replaced by small stand-ins passed through `mocks`.
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { Writable } from 'node:stream'
import ts from 'typescript'

// Several storefront suites reuse these behavioral contracts from their own
// package. Resolve the application under test from that package's working
// directory so an imported contract exercises the caller's source tree, not
// Literaria's copy. Direct invocations outside a storefront keep the local
// Literaria fallback.
const callerSrc = path.join(process.cwd(), 'src')
const src = fs.existsSync(callerSrc) ? callerSrc : new URL('../../src/', import.meta.url).pathname
const nodeRequire = createRequire(import.meta.url)
const EXTENSIONS = ['', '.ts', '.tsx', '/index.ts', '/index.tsx']

function commonJsNamespace(value) {
  if (value && value.__esModule) return value
  return Object.assign({ default: value }, value == null ? {} : Object(value))
}

export function compileForCoverage(file) {
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      allowSyntheticDefaultImports: true,
      esModuleInterop: false,
      sourceMap: true,
      inlineSources: true,
    },
  })
  const map = JSON.parse(compiled.sourceMapText)
  map.sources = [file]
  map.mappings = ';' + map.mappings
  const js = compiled.outputText.replace(/\/\/# sourceMappingURL=.*$/m, '')
  const sourceMap = 'data:application/json;base64,' + Buffer.from(JSON.stringify(map)).toString('base64')
  return { js, sourceMap }
}

function resolveProject(name, from) {
  let base
  if (name.startsWith('@modules/')) base = path.join(src, 'modules', name.slice(9))
  else if (name.startsWith('@lib/')) base = path.join(src, 'lib', name.slice(5))
  else if (name.startsWith('.')) base = path.resolve(path.dirname(from), name)
  else return null
  for (const ext of EXTENSIONS) {
    const file = base + ext
    if (fs.existsSync(file) && fs.statSync(file).isFile()) return file
  }
  throw new Error(`Cannot resolve ${name} from ${from}`)
}

export function createLoader(mocks = {}) {
  const cache = new Map()
  const load = (file) => {
    if (cache.has(file)) return cache.get(file).exports
    const module = { exports: {} }
    cache.set(file, module)
    const { js, sourceMap } = compileForCoverage(file)
    const require = (name) => {
      if (name in mocks) return commonJsNamespace(mocks[name])
      const project = resolveProject(name, file)
      if (project) return load(project)
      return commonJsNamespace(nodeRequire(name))
    }
    vm.runInThisContext(`(function (exports, require, module) {\n${js}\n})\n//# sourceMappingURL=${sourceMap}`, { filename: file })(module.exports, require, module)
    return module.exports
  }
  return (relativeToSrc) => load(path.join(src, relativeToSrc))
}

/** Renders a React element (async server components included) to an HTML string. */
export async function renderHtml(element) {
  const { renderToPipeableStream } = nodeRequire('react-dom/server')
  return new Promise((resolve, reject) => {
    let html = ''
    const sink = new Writable({ write(chunk, _enc, done) { html += chunk; done() } })
    sink.on('finish', () => resolve(html))
    const stream = renderToPipeableStream(element, {
      onAllReady() { stream.pipe(sink) },
      onShellError: reject,
      onError: reject,
    })
  })
}

import React from 'react'

/** Stand-ins for Next.js runtime modules. */
export const nextMocks = {
  'server-only': {},
  '@modules/literaria/components/BookVideos': { __esModule: true, default: () => null },
  'next/headers': { headers: async () => new Headers() },
  'next/link': { __esModule: true, default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children) },
  'next/navigation': {
    useParams: () => ({}),
    usePathname: () => '/',
    useRouter: () => ({ push() {}, replace() {} }),
    useSearchParams: () => new URLSearchParams(),
    notFound: () => { throw Object.assign(new Error('NEXT_NOT_FOUND'), { digest: 'NEXT_NOT_FOUND' }) },
  },
}
