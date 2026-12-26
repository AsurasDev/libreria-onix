import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const file = new URL('../../safe-start.mjs', import.meta.url);
const source = readFileSync(file, 'utf8');
const name = 'ONIX allowed';
const usedName = '03 · Segundazo · inventario ERPNext a Medusa';
const themaName = '04 · Clasificación Thema con IA';
const themaEnv = {
  THEMA_WORKFLOW_ENABLED: 'true', ANTHROPIC_API_KEY: 'qa-anthropic',
  ONIX_SYNC_URL: 'http://onix-sync.invalid', ONIX_SYNC_SECRET: 'qa-sync',
};
const akeneoMedusaName = '06 · Eventos de Akeneo a Medusa';
const akeneoMedusaId = 'LibreriaAkeneoMedusaEvents';
const akeneoMedusaPath = '/tmp/akeneo-medusa-events-workflow.json';
const akeneoMedusaEnv = {
  AKENEO_MEDUSA_WORKFLOW_ENABLED: 'true', MEDUSA_BASE_URL: 'http://medusa.invalid',
};
const erpInventoryName = '07 · Precios e inventario ERPNext a Medusa';
const erpInventoryId = 'LibreriaErpInventory07';
const erpInventoryPath = '/tmp/erp-inventory-workflow.json';
const erpCredentialsPath = '/tmp/erp-inventory-credentials.json';
const erpInventoryEnv = {
  ERP_INVENTORY_WORKFLOW_ENABLED: 'true', N8N_ERP_INVENTORY_WEBHOOK_TOKEN: 'qa-ingress',
  ERP_INVENTORY_MEDUSA_LITERARIA_URL: 'http://literaria.invalid', ERP_INVENTORY_MEDUSA_FILOSOFICA_URL: 'http://filosofica.invalid',
  ERP_INVENTORY_MEDUSA_LITERARIA_API_KEY: 'qa-literaria', ERP_INVENTORY_MEDUSA_FILOSOFICA_API_KEY: 'qa-filosofica',
};

async function boot({ workflows = [], env = {}, desired = {}, verification, fail, themaArtifact, akeneoMedusaArtifact,
  erpInventoryArtifact } = {}) {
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
  files.set('/opt/libreria-onix/04-thema-clasificacion.json', JSON.stringify(themaArtifact ?? {
    name: themaName, nodes: [
      { id: 'thema-model', credentials: { anthropicApi: { id: 'CONFIGURE_ANTHROPIC' } } },
      { id: 'thema-tool' },
    ],
  }));
  files.set('/opt/libreria-onix/05-celesa-intake.json', JSON.stringify({name:'05 · Recepción automática CSV Celesa',nodes:[{id:'intake'}]}));
  files.set('/opt/libreria-onix/06-akeneo-medusa-events.json', JSON.stringify(akeneoMedusaArtifact ?? {
    id: akeneoMedusaId, name: akeneoMedusaName, nodes: [{ id: 'akeneo-medusa-webhook' }],
    versionId: 'stale', activeVersionId: 'stale', versionCounter: 12,
  }));
  files.set('/opt/libreria-onix/07-erpnext-book-inventory.json', JSON.stringify(erpInventoryArtifact ?? {
    id: erpInventoryId, name: erpInventoryName, nodes: [{ id: 'erp-inventory-webhook' }], active: true,
    versionId: 'stale', activeVersionId: 'stale', versionCounter: 12,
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

test('the Thema workflow stays retired unless enabled, and then binds its own credential', async () => {
  const workflows = [{ id: 'keep', name }, { id: 'thema', name: themaName }, { id: 'thema-dup', name: themaName }];
  const off = await boot({ workflows });
  assert.equal(off.error, undefined);
  assert(off.commands.some(args => args.includes('--id=thema') && args.includes('--active=false')));
  assert(!off.writes.some(write => write.path.includes('thema')));

  const on = await boot({ env: themaEnv, workflows });
  assert.equal(on.error, undefined);
  assert(!on.commands.some(args => args.includes('--id=thema') && args.includes('--active=false')));
  assert(on.commands.some(args => args.includes('--id=thema-dup') && args.includes('--active=false')));
  const credentials = on.writes.find(write => write.path === '/tmp/thema-credentials.json');
  assert.equal(credentials.options.mode, 0o600);
  assert.deepEqual(credentials.value, [{
    id: 'LibreriaAnthropic', name: 'Anthropic Librería', type: 'anthropicApi', data: { apiKey: 'qa-anthropic' },
  }]);
  assert(on.deleted.includes('/tmp/thema-credentials.json'));
  const imported = on.writes.find(write => write.path === '/tmp/thema-workflow.json').value;
  assert.equal(imported.id, 'thema');
  assert.equal(imported.nodes[0].credentials.anthropicApi.id, 'LibreriaAnthropic');
  assert(on.commands.some(args => args.includes('--id=thema') && args.includes('--active=true')));

  const fresh = await boot({ env: themaEnv });
  assert.equal(fresh.writes.find(write => write.path === '/tmp/thema-workflow.json').value.id, 'LibreriaThemaClasificacion');
});

test('the Thema workflow fails closed without its variables or with an unexpected artifact', async () => {
  for (const key of ['ANTHROPIC_API_KEY', 'ONIX_SYNC_URL', 'ONIX_SYNC_SECRET']) {
    const run = await boot({ env: { ...themaEnv, [key]: '' } });
    assert.match(run.error?.message ?? '', new RegExp(key));
    assert(!run.writes.some(write => write.path === '/tmp/thema-credentials.json'));
  }
  const failed = await boot({ env: themaEnv, fail: args => args[0] === 'import:credentials' });
  assert.match(failed.error?.message ?? '', /fixture command failure/);
  assert(failed.deleted.includes('/tmp/thema-credentials.json'));
  const renamed = await boot({ env: themaEnv, themaArtifact: { name: 'otro', nodes: [] } });
  assert.match(renamed.error?.message ?? '', /no coincide con 04/);
});

const intakeName = '05 · Recepción automática CSV Celesa';
const intakeEnv = {ONIX_SYNC_URL:'http://sync.invalid',ONIX_SYNC_SECRET:'qa-sync',CELESA_INTAKE_ENABLED:'true',ERP_BASE_URL:'http://erp.invalid',CELESA_INTAKE_WEBHOOK_TOKEN:'qa-only',CELESA_ERP_AUTHORIZATION:'token qa:only'};
test('Celesa opt-in provisions credentials privately and reuses one workflow', async () => {
  for (const workflows of [[],[{id:'existing',name:intakeName},{id:'duplicate',name:intakeName}]]) {
    const run = await boot({env:intakeEnv,workflows});
    assert.equal(run.error,undefined);
    assert(run.deleted.includes('/tmp/celesa-intake-credentials.json'));
    const credentials = run.writes.find(w=>w.path === '/tmp/celesa-intake-credentials.json');
    assert.equal(credentials.options.mode,0o600);
    assert.equal(credentials.value[1].data.value,'token qa:only');
    const active = run.commands.filter(a=>a.includes('--active=true'));
    assert(active.some(a=>a.includes(workflows.length ? '--id=existing':'--id=CelesaIntake05')));
    if(workflows.length) assert(run.commands.some(a=>a.includes('--id=duplicate') && a.includes('--active=false')));
  }
});
test('Celesa configuration fails closed and cleans credentials after import failure', async () => {
  for (const key of ['ERP_BASE_URL','CELESA_INTAKE_WEBHOOK_TOKEN','CELESA_ERP_AUTHORIZATION','ONIX_SYNC_URL','ONIX_SYNC_SECRET']) {
    const env = {...intakeEnv}; delete env[key];
    const run = await boot({env});
    assert.match(run.error.message,new RegExp(key));
  }
  const run=await boot({env:intakeEnv,fail:args=>args[0]==='import:credentials'});
  assert(run.error);
  assert(run.deleted.includes('/tmp/celesa-intake-credentials.json'));
});

test('Akeneo relay and duplicate workflows are deactivated by default', async () => {
  const workflows = [
    { id: 'legacy', name: '02 · Akeneo → Medusa' },
    { id: 'duplicate', name: akeneoMedusaName },
    { id: akeneoMedusaId, name: akeneoMedusaName },
  ];
  const run = await boot({ workflows });
  assert.equal(run.error, undefined);
  const disabled = run.commands.filter(args => args.includes('--active=false')).map(args => args[1]);
  assert.deepEqual(disabled, ['--id=legacy', '--id=duplicate', `--id=${akeneoMedusaId}`]);
  assert(!run.writes.some(write => write.path === akeneoMedusaPath));
  assert.equal(run.result.akeneoMedusaWorkflowId, null);
});

test('Akeneo relay imports and activates one stable identity without credentials', async () => {
  for (const workflows of [
    [],
    [
      { id: 'duplicate', name: akeneoMedusaName },
      { id: akeneoMedusaId, name: akeneoMedusaName },
      { id: 'legacy', name: '02 · Akeneo → Medusa' },
    ],
  ]) {
    const run = await boot({ workflows, env: akeneoMedusaEnv });
    assert.equal(run.error, undefined);
    const imported = run.writes.find(write => write.path === akeneoMedusaPath);
    assert.deepEqual(imported.value, {
      id: akeneoMedusaId, name: akeneoMedusaName, active: false,
      nodes: [{ id: 'akeneo-medusa-webhook' }],
    });
    assert(run.deleted.includes(akeneoMedusaPath));
    assert(!run.commands.some(args => args[0] === 'import:credentials'));
    assert.equal(run.result.akeneoMedusaWorkflowId, akeneoMedusaId);

    const importIndex = run.commands.findIndex(args => args.includes(`--input=${akeneoMedusaPath}`));
    const enabledIndex = run.commands.findIndex(args => args.includes(`--id=${akeneoMedusaId}`) && args.includes('--active=true'));
    assert(importIndex >= 0 && enabledIndex > importIndex);
    assert(!run.commands.some(args => args.includes(`--id=${akeneoMedusaId}`) && args.includes('--active=false')));
    for (const { id } of workflows.filter(workflow => workflow.id !== akeneoMedusaId)) {
      assert(run.commands.some(args => args.includes(`--id=${id}`) && args.includes('--active=false')));
    }
  }
});

test('Akeneo relay can be published while its runtime credentials are pending', async () => {
  const run = await boot({ env: {
    AKENEO_MEDUSA_WORKFLOW_ENABLED: 'true',
    MEDUSA_BASE_URL: 'http://medusa:9000',
  } });
  assert.equal(run.error, undefined);
  assert.equal(run.result.akeneoMedusaWorkflowId, akeneoMedusaId);
  assert(run.commands.some(args => args.includes('--id=LibreriaOnixDirectusAkeneo') && args.includes('--active=true')));
});

test('Akeneo relay rejects invalid startup configuration before modifying workflow state', async () => {
  for (const [options, expected] of [
    [{ env: { AKENEO_MEDUSA_WORKFLOW_ENABLED: 'true' } }, /requiere MEDUSA_BASE_URL/],
    [{ akeneoMedusaArtifact: { id: 'wrong-id', name: akeneoMedusaName } }, /no coincide/],
    [{ akeneoMedusaArtifact: { id: akeneoMedusaId, name: 'Otro' } }, /no coincide/],
    [{ workflows: [{ id: akeneoMedusaId, name: 'Otro' }] }, /pertenece a otro/],
  ]) {
    const run = await boot({ env: akeneoMedusaEnv, ...options });
    assert.match(run.error?.message ?? '', expected);
    assert(run.commands.every(args => args[0] === 'export:workflow'));
    assert.equal(run.writes.length, 0);
  }
});

test('Akeneo relay import failure leaves its workflow unpublished and cleans the file', async () => {
  const run = await boot({ env: akeneoMedusaEnv, fail: args => args.includes(`--input=${akeneoMedusaPath}`) });
  assert.match(run.error?.message ?? '', /fixture command failure/);
  assert(run.deleted.includes(akeneoMedusaPath));
  assert(!run.commands.some(args => args.includes(`--id=${akeneoMedusaId}`) && args.includes('--active=true')));
  assert.equal(run.result, undefined);
});

test('ERP inventory relay is opt-in and retires duplicate identities', async () => {
  const workflows = [
    { id: erpInventoryId, name: erpInventoryName }, { id: 'duplicate', name: erpInventoryName },
    { id: 'used', name: usedName },
  ];
  const disabledIds = run => run.commands.filter(args => args.includes('--active=false')).map(args => args[1]);
  const off = await boot({ workflows });
  assert.equal(off.error, undefined);
  assert.deepEqual(disabledIds(off), [`--id=${erpInventoryId}`, '--id=duplicate', '--id=used']);
  assert(!off.writes.some(({ path }) => [erpInventoryPath, erpCredentialsPath].includes(path)));
  assert.equal(off.result.erpInventoryWorkflowId, null);

  const on = await boot({ workflows, env: {
    ...erpInventoryEnv, SEGUNDAZO_WORKFLOW_ENABLED: 'true', SEGUNDAZO_WEBHOOK_TOKEN: 'qa-used-ingress',
    SEGUNDAZO_MEDUSA_API_KEY: 'qa-used-medusa', MEDUSA_BASE_URL: 'http://used.invalid',
  } });
  assert.equal(on.error, undefined);
  assert.deepEqual(disabledIds(on), ['--id=duplicate']);
  assert(on.commands.some(args => args.includes('--id=used') && args.includes('--active=true')));
  assert.equal(on.result.erpInventoryWorkflowId, erpInventoryId);
});

test('ERP inventory relay imports separate native credentials before publishing one stable workflow', async () => {
  const run = await boot({ env: erpInventoryEnv });
  assert.equal(run.error, undefined);
  const credentials = run.writes.find(({ path }) => path === erpCredentialsPath);
  assert.equal(credentials.options.mode, 0o600);
  assert.deepEqual(credentials.value.map(({ id, type, data }) => [id, type, data]), [
    ['ErpInventoryIngress07', 'httpHeaderAuth', { name: 'Authorization', value: 'Bearer qa-ingress' }],
    ['ErpInventoryLiteraria07', 'httpHeaderAuth', { name: 'Authorization', value: `Basic ${Buffer.from('qa-literaria:').toString('base64')}` }],
    ['ErpInventoryFilosofica07', 'httpHeaderAuth', { name: 'Authorization', value: `Basic ${Buffer.from('qa-filosofica:').toString('base64')}` }],
  ]);
  const imported = run.writes.find(({ path }) => path === erpInventoryPath);
  assert.deepEqual(imported.value, {
    id: erpInventoryId, name: erpInventoryName, active: false, nodes: [{ id: 'erp-inventory-webhook' }],
  });
  assert(run.deleted.includes(erpCredentialsPath));
  assert(run.deleted.includes(erpInventoryPath));
  const credentialsIndex = run.commands.findIndex(args => args.includes(`--input=${erpCredentialsPath}`));
  const workflowIndex = run.commands.findIndex(args => args.includes(`--input=${erpInventoryPath}`));
  const enabledIndex = run.commands.findIndex(args => args.includes(`--id=${erpInventoryId}`) && args.includes('--active=true'));
  assert(credentialsIndex >= 0 && workflowIndex > credentialsIndex && enabledIndex > workflowIndex);
  assert.equal(run.result.erpInventoryWorkflowId, erpInventoryId);
});

test('ERP inventory relay remains inactive with missing settings while the other workflows start', async () => {
  const required = Object.keys(erpInventoryEnv).filter(key => key !== 'ERP_INVENTORY_WORKFLOW_ENABLED');
  for (const key of required) {
    const run = await boot({ workflows: [{ id: erpInventoryId, name: erpInventoryName }],
      env: { ...erpInventoryEnv, ...akeneoMedusaEnv, [key]: '  ' } });
    assert.equal(run.error, undefined);
    assert.deepEqual(run.result.erpInventoryMissingConfiguration, [key]);
    assert.equal(run.result.erpInventoryWorkflowId, null);
    assert.equal(run.result.akeneoMedusaWorkflowId, akeneoMedusaId);
    assert(run.commands.some(args => args.includes(`--id=${erpInventoryId}`) && args.includes('--active=false')));
    assert(!run.writes.some(({ path }) => [erpInventoryPath, erpCredentialsPath].includes(path)));
    assert(run.commands.some(args => args.includes('--id=LibreriaOnixDirectusAkeneo') && args.includes('--active=true')));
  }
});

test('ERP inventory relay rejects invalid identity and does not publish after either import fails', async () => {
  for (const options of [
    { erpInventoryArtifact: { id: 'wrong', name: erpInventoryName } },
    { erpInventoryArtifact: { id: erpInventoryId, name: 'wrong' } },
    { workflows: [{ id: erpInventoryId, name: 'wrong' }] },
  ]) {
    const run = await boot({ env: erpInventoryEnv, ...options });
    assert.match(run.error?.message ?? '', /flujo 07/);
    assert.equal(run.writes.length, 0);
  }
  for (const path of [erpCredentialsPath, erpInventoryPath]) {
    const run = await boot({ env: erpInventoryEnv, fail: args => args.includes(`--input=${path}`) });
    assert.match(run.error?.message ?? '', path === erpCredentialsPath ? /falló el comando/ : /fixture command failure/);
    if (path === erpCredentialsPath) assert.doesNotMatch(run.error.message, /fixture command failure/);
    assert(run.deleted.includes(path));
    assert(!run.commands.some(args => args.includes(`--id=${erpInventoryId}`) && args.includes('--active=true')));
  }
});

test('split validates all destinations before modifying the existing workflows', async () => {
  const env = {
    ...erpInventoryEnv, ...akeneoMedusaEnv,
    SEGUNDAZO_WORKFLOW_ENABLED: 'true', SEGUNDAZO_WEBHOOK_TOKEN: 'qa-used',
    SEGUNDAZO_MEDUSA_API_KEY: 'qa-segundazo', SEGUNDAZO_MEDUSA_URL: akeneoMedusaEnv.MEDUSA_BASE_URL,
    ERP_INVENTORY_MEDUSA_SHARED_API_KEY: 'qa-previous',
    ERP_INVENTORY_MEDUSA_LITERARIA_URL: 'https://lit.invalid',
    ERP_INVENTORY_MEDUSA_FILOSOFICA_URL: akeneoMedusaEnv.MEDUSA_BASE_URL,
    AKENEO_NATIVE_WEBHOOK_SECRET: 'qa-signer', AKENEO_MEDUSA_INGEST_TOKEN: 'qa-shared',
    MEDUSA_SPLIT_STORES: 'literaria', AKENEO_MEDUSA_INGEST_TOKEN_LITERARIA: 'qa-lit',
  };
  const result = await boot({ env });
  assert.equal(result.error, undefined);
  assert(result.writes.find(w => w.path === erpCredentialsPath).value.some(c => c.id === 'ErpInventoryShared07'));
  const complete = {
    ...env, MEDUSA_SPLIT_STORES: 'literaria,segundazo-libros,filosofica',
    SEGUNDAZO_MEDUSA_URL: 'https://used.invalid', ERP_INVENTORY_MEDUSA_FILOSOFICA_URL: 'https://fil.invalid',
    AKENEO_MEDUSA_INGEST_TOKEN_SEGUNDAZO: 'qa-used-ingest', AKENEO_MEDUSA_INGEST_TOKEN_FILOSOFICA: 'qa-fil',
    MEDUSA_LEGACY_ORDERS_RETIRED: 'true', MEDUSA_BASE_URL: '', ERP_INVENTORY_MEDUSA_SHARED_API_KEY: '',
  };
  const retired = await boot({ env: complete });
  assert.equal(retired.error, undefined);
  assert(!retired.writes.find(w => w.path === erpCredentialsPath).value.some(c => c.id === 'ErpInventoryShared07'));
  for (const invalid of [
    { ...env, MEDUSA_SPLIT_STORES: 'bad' }, { ...env, MEDUSA_SPLIT_STORES: 'literaria,literaria' },
    { ...env, SEGUNDAZO_MEDUSA_URL: 'https://wrong.invalid' }, { ...env, MEDUSA_LEGACY_ORDERS_RETIRED: 'true' },
    { ...env, AKENEO_MEDUSA_INGEST_TOKEN_LITERARIA: '' }, { ...env, ERP_INVENTORY_MEDUSA_LITERARIA_URL: 'http://lit.invalid' },
    { ...complete, SEGUNDAZO_MEDUSA_URL: 'https://lit.invalid' },
    { ...complete, AKENEO_MEDUSA_INGEST_TOKEN_SEGUNDAZO: 'qa-lit' },
    { ...complete, SEGUNDAZO_MEDUSA_API_KEY: 'qa-literaria' }
  ]) {
    const run = await boot({ env: invalid });
    assert(run.error);
    assert.equal(run.writes.length, 0);
    assert(!run.error.message.includes('qa-'));
  }
});
