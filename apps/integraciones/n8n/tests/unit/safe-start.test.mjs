import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const file = new URL('../../safe-start.mjs', import.meta.url);
const source = readFileSync(file, 'utf8');
const name = 'ONIX allowed';
const usedName = '03 · Segundazo · inventario ERPNext a Medusa';

async function boot({ workflows = [], env = {}, desired = {}, verification, fail } = {}) {
  const files = new Map();
  const commands = [];
  const writes = [];
  const deleted = [];
  let result;
  const wanted = { name, nodes: [{ id: 'onix' }], versionId: 'old', activeVersionId: 'old', versionCounter: 12, ...desired };
  files.set('/opt/libreria-onix/01-onix-a-akeneo.json', JSON.stringify(wanted));
  files.set('/opt/libreria-onix/03-segundazo-inventory.json', JSON.stringify({
    name: usedName, nodes: [
      { id: 'segundazo-in', credentials: { httpHeaderAuth: {} } },
      { id: 'segundazo-out', credentials: { httpHeaderAuth: {} } },
    ],
  }));
  const implementations = {
    'node:child_process': { spawnSync(binary, args) {
      assert.equal(binary, 'n8n');
      commands.push(args);
      if (fail?.(args)) return { status: 1, stderr: 'fixture command failure' };
      if (args[0] === 'export:workflow') {
        const output = args.find(x => x.startsWith('--output=')).slice(9);
        const exported = args.includes('--all') ? workflows : verification ?? [{ ...wanted }];
        files.set(output, JSON.stringify(exported));
      }
      return { status: 0, stdout: '' };
    } },
    'node:fs': {
      readFileSync(path) {
        assert(files.has(path), `unexpected file read: ${path}`);
        return files.get(path);
      },
      writeFileSync(path, value, options) { files.set(path, value); writes.push({ path, value: JSON.parse(value), options }); },
      unlinkSync(path) { files.delete(path); deleted.push(path); },
    },
  };
  const context = vm.createContext({ Buffer, process: {
    env: { N8N_ALLOWED_WORKFLOW_NAME: name, ...env }, stdout: { write(value) { result = JSON.parse(value); } },
  } });
  const module = new vm.SourceTextModule(source, { context, identifier: file.href });
  await module.link(specifier => {
    assert(specifier in implementations, `unexpected import: ${specifier}`);
    const values = implementations[specifier];
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    }, { context });
  });
  let error;
  try { await module.evaluate(); } catch (caught) { error = caught; }
  return { commands, writes, deleted, result, error };
}

test('imports only the versioned workflow, disables retired workflows and duplicate identities', async () => {
  const run = await boot({ workflows: [
    { id: 'keep', name }, { id: 'duplicate', name }, { id: 'retired', name: 'Old workflow' },
  ] });
  assert.equal(run.error, undefined);
  assert(run.commands.some(args => args.includes('--id=retired') && args.includes('--active=false')));
  assert(run.commands.some(args => args.includes('--id=duplicate') && args.includes('--active=false')));
  const imported = run.writes[0].value;
  assert.equal(imported.id, 'keep');
  assert.equal(imported.active, true);
  for (const key of ['versionId', 'activeVersionId', 'versionCounter']) assert(!(key in imported));
  assert.equal(run.result.safeStart, true);
  assert.equal(run.result.retiredDisabled, 1);
  assert.equal(run.result.duplicatesDisabled, 1);
});

test('the Segundazo workflow is retired unless it is enabled, and only it is spared', async () => {
  const workflows = [{ id: 'keep', name }, { id: 'used', name: usedName }, { id: 'retired', name: 'Old workflow' }];
  const env = { SEGUNDAZO_WORKFLOW_ENABLED: 'true', SEGUNDAZO_WEBHOOK_TOKEN: 'qa-token', SEGUNDAZO_MEDUSA_API_KEY: 'qa-key', MEDUSA_BASE_URL: 'http://medusa.invalid' };
  const disabled = run => run.commands.filter(args => args.includes('--active=false')).map(args => args[1]);
  const enabled = await boot({ env, workflows });
  assert.equal(enabled.error, undefined);
  assert.deepEqual(disabled(enabled), ['--id=retired']);
  assert.equal(enabled.result.retiredDisabled, 1);
  const off = await boot({ workflows });
  assert.equal(off.error, undefined);
  assert.deepEqual(disabled(off), ['--id=used', '--id=retired']);
  assert.equal(off.result.retiredDisabled, 2);
});

test('first installation uses a stable workflow identity', async () => {
  const run = await boot();
  assert.equal(run.error, undefined);
  assert.equal(run.result.workflowId, 'LibreriaOnixDirectusAkeneo');
});

test('fails closed without an allowed name, on command failure, or on an unexpected artifact', async () => {
  for (const [options, message] of [
    [{ env: { N8N_ALLOWED_WORKFLOW_NAME: '' } }, /requiere N8N_ALLOWED_WORKFLOW_NAME/],
    [{ fail: args => args[0] === 'export:workflow' }, /fixture command failure/],
    [{ desired: { name: 'unapproved' } }, /no coincide/],
    [{ verification: [] }, /verificación/],
    [{ verification: [{ name: 'wrong', nodes: [] }] }, /verificación/],
    [{ verification: [{ name, nodes: [] }] }, /verificación/],
  ]) {
    const run = await boot(options);
    assert.match(run.error?.message ?? '', message);
    assert.equal(run.result, undefined);
  }
});

test('Segundazo validates each required credential before writing a credential file', async () => {
  const credentials = { SEGUNDAZO_WORKFLOW_ENABLED: 'true', SEGUNDAZO_WEBHOOK_TOKEN: 'qa-token', SEGUNDAZO_MEDUSA_API_KEY: 'qa-key', MEDUSA_BASE_URL: 'http://medusa.invalid' };
  for (const key of ['SEGUNDAZO_WEBHOOK_TOKEN', 'SEGUNDAZO_MEDUSA_API_KEY', 'MEDUSA_BASE_URL']) {
    const run = await boot({ env: { ...credentials, [key]: '' } });
    assert.match(run.error?.message ?? '', new RegExp(key));
    assert(!run.writes.some(write => write.path.endsWith('credentials.json')));
  }
});

test('Segundazo preserves one identity, binds headers and removes temporary credentials', async () => {
  const env = { SEGUNDAZO_WORKFLOW_ENABLED: 'true', SEGUNDAZO_WEBHOOK_TOKEN: 'qa-token', SEGUNDAZO_MEDUSA_API_KEY: 'qa-key', MEDUSA_BASE_URL: 'http://medusa.invalid' };
  for (const existing of [[], [{ name: usedName, id: 'used' }, { name: usedName, id: 'duplicate-used' }]]) {
    const run = await boot({ env, workflows: existing });
    assert.equal(run.error, undefined);
    const credentials = run.writes.find(write => write.path.endsWith('credentials.json'));
    assert.equal(credentials.options.mode, 0o600);
    assert.equal(credentials.value[0].data.value, 'Bearer qa-token');
    assert.equal(credentials.value[1].data.value, `Basic ${Buffer.from('qa-key:').toString('base64')}`);
    assert(run.deleted.includes(credentials.path));
    const used = run.writes.find(write => write.path.endsWith('segundazo-workflow.json')).value;
    assert.equal(used.id, existing.length ? 'used' : 'LibreriaSegundazoInventory');
    assert.equal(used.nodes[0].credentials.httpHeaderAuth.id, 'SegundazoErpHeader');
    assert.equal(used.nodes[1].credentials.httpHeaderAuth.id, 'SegundazoMedusaHeader');
    if (existing.length) assert(run.commands.some(args => args.includes('--id=duplicate-used') && args.includes('--active=false')));
  }
  const failed = await boot({ env, fail: args => args[0] === 'import:credentials' });
  assert.match(failed.error?.message ?? '', /fixture command failure/);
  assert(failed.deleted.includes('/tmp/segundazo-credentials.json'));
});
