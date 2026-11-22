import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Execute a CLI/module in its own realm. Every imported dependency is explicit:
// no real database, filesystem mutation or network call can escape this harness.
export async function executeModule(file, { imports = {}, env = {}, args = [], globals = {}, cli = true } = {}) {
  const logs = [], errors = [], output = [];
  const exit = code => { throw Object.assign(new Error('CLI exit'), { exitCode: code }); };
  const context = vm.createContext({ URL, URLSearchParams, Buffer, setTimeout, clearTimeout,
    console: { log: value => logs.push(value), error: value => errors.push(value), warn: value => errors.push(value) },
    process: { env, argv: ['node', cli ? file.pathname : '/test-driver', ...args], exit,
      stdout: { write: value => output.push(value) }, stderr: { write: value => errors.push(value) } },
    ...globals });
  const module = new vm.SourceTextModule(readFileSync(file, 'utf8'), { context, identifier: file.href,
    initializeImportMeta(meta) { meta.url = file.href; } });
  await module.link(specifier => {
    assert(specifier in imports, `unexpected dependency ${specifier}`);
    const values = imports[specifier];
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    }, { context });
  });
  let error;
  try { await module.evaluate(); } catch (caught) { error = caught; }
  return { exports: module.namespace, logs, errors, output, error,
    exit: error?.exitCode };
}
