import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { themaClassificationSchema } from '../../../../catalogo-libros/src/thema-prompt.mjs';
import { themaWebhookPath } from '../../../../catalogo-libros/src/thema-webhook-flow.mjs';

const workflow = JSON.parse(await readFile(new URL('../../workflows/04-thema-clasificacion.json', import.meta.url), 'utf8'));
const byName = (name) => {
  const node = workflow.nodes.find((candidate) => candidate.name === name);
  assert.ok(node, `falta el nodo ${name}`);
  return node;
};
// JSON normaliza los objetos creados en el contexto aislado de vm.
const run = (name, context) => JSON.parse(JSON.stringify(
  vm.runInNewContext(`(function(){${byName(name).parameters.jsCode}})()`, context)
));
const next = (from, output = 0) => workflow.connections[from]?.main?.[output]?.map((link) => link.node) ?? [];
const feeds = (from, type) => workflow.connections[from]?.[type]?.[0]?.map((link) => link.node) ?? [];

test('el flujo 04 tiene nombre estable, ids únicos y conexiones a nodos existentes', () => {
  assert.equal(workflow.name, '04 · Clasificación Thema con IA');
  assert.deepEqual(workflow.settings, { executionOrder: 'v1', timezone: 'America/Bogota' });
  const names = new Set(workflow.nodes.map((node) => node.name));
  assert.equal(new Set(workflow.nodes.map((node) => node.id)).size, workflow.nodes.length);
  for (const [from, outputs] of Object.entries(workflow.connections)) {
    assert.ok(names.has(from), from);
    for (const links of Object.values(outputs).flat()) for (const link of links) assert.ok(names.has(link.node), link.node);
  }
  assert.equal(workflow.nodes.some((node) => node.type.endsWith('scheduleTrigger')), false);
});

test('el webhook usa la ruta del flujo de Directus y responde 202 sin esperar al agente', () => {
  const webhook = byName('Webhook sinopsis');
  assert.equal(webhook.parameters.path, themaWebhookPath);
  assert.equal(webhook.parameters.httpMethod, 'POST');
  assert.equal(webhook.parameters.responseMode, 'onReceived');
  assert.equal(webhook.parameters.options.responseCode, 202);
  assert.deepEqual(next('Webhook sinopsis'), ['Validar evento Directus']);
  assert.deepEqual(next('Validar evento Directus'), ['Resolver libros']);
  assert.deepEqual(next('Lote manual'), ['Libros pendientes']);
  assert.deepEqual(next('Resolver libros'), ['Separar libros']);
  assert.deepEqual(next('Libros pendientes'), ['Separar libros']);
});

test('solo acepta eventos firmados de text_contents', () => {
  const $env = { DIRECTUS_WEBHOOK_SECRET: 'qa-secret' };
  const headers = { 'x-onix-webhook-secret': 'qa-secret' };
  const event = { event: 'text_contents.items.update', collection: 'text_contents', keys: ['t1'] };
  assert.deepEqual(run('Validar evento Directus', { $env, $json: { headers, body: event } })[0].json, {
    collection: 'text_contents', key: null, keys: ['t1']
  });
  assert.equal(run('Validar evento Directus', { $env, $json: { headers, body: { ...event, event: 'items.create', key: 't2', keys: undefined } } })[0].json.key, 't2');
  for (const [json, env] of [
    [{ headers: {}, body: event }, $env],
    [{ headers: { 'x-onix-webhook-secret': 'otro' }, body: event }, $env],
    [{ headers, body: event }, {}],
    [{ headers, body: { ...event, collection: 'book_subjects', event: 'book_subjects.items.update' } }, $env],
    [{ headers, body: { ...event, event: 'text_contents.items.delete' } }, $env]
  ]) {
    assert.throws(() => run('Validar evento Directus', { $env: env, $json: json }));
  }
});

test('separa un item por libro sin duplicados', () => {
  const items = [
    { json: { items: [{ book_id: 'a' }, { book_id: 'b' }, { book_id: 'a' }, {}] } },
    { json: { items: [{ book_id: 'c' }] } },
    { json: {} }
  ];
  const books = run('Separar libros', { $input: { all: () => items } });
  assert.deepEqual(books.map((item) => item.json.book_id), ['a', 'b', 'c']);
});

test('todas las llamadas a onix-sync usan su URL y el bearer del entorno', () => {
  const http = workflow.nodes.filter((node) => ['n8n-nodes-base.httpRequest', 'n8n-nodes-base.httpRequestTool'].includes(node.type));
  assert.equal(http.length, 7);
  for (const node of http) {
    assert.match(node.parameters.url, /^=\{\{ \$env\.ONIX_SYNC_URL \}\}\/thema\//, node.name);
    assert.deepEqual(node.parameters.headerParameters.parameters, [
      { name: 'Authorization', value: '=Bearer {{ $env.ONIX_SYNC_SECRET }}' }
    ], node.name);
    assert.ok(node.parameters.options.timeout <= 30000, node.name);
  }
  assert.equal(byName('Pedir contexto').retryOnFail, true);
  assert.match(byName('Pedir contexto').parameters.url, /\/thema\/books\/\{\{ encodeURIComponent\(\$json\.book_id\) \}\}\/context$/);
  assert.deepEqual(next('Pedir contexto'), ['¿Necesita clasificación?']);
  assert.deepEqual(next('¿Necesita clasificación?', 0), ['Clasificador Thema']);
  assert.deepEqual(next('¿Necesita clasificación?', 1), []);
});

test('el agente usa Claude, las tres herramientas Thema y el esquema del catálogo', () => {
  const agent = byName('Clasificador Thema');
  assert.equal(agent.type, '@n8n/n8n-nodes-langchain.agent');
  assert.equal(agent.typeVersion, 3.1);
  assert.equal(agent.parameters.promptType, 'define');
  assert.equal(agent.parameters.text, '={{ $json.user_message }}');
  assert.equal(agent.parameters.hasOutputParser, true);
  assert.equal(agent.parameters.options.systemMessage, '={{ $json.system_prompt }}');
  assert.equal(agent.onError, 'continueRegularOutput');

  const model = byName('Claude');
  assert.equal(model.type, '@n8n/n8n-nodes-langchain.lmChatAnthropic');
  assert.deepEqual(model.parameters.model, { __rl: true, mode: 'id', value: 'claude-sonnet-5-5' });
  assert.deepEqual(model.credentials, { anthropicApi: { id: 'CONFIGURE_ANTHROPIC', name: 'Anthropic Librería' } });
  assert.deepEqual(feeds('Claude', 'ai_languageModel'), ['Clasificador Thema']);

  const tools = { thema_hijos: '/thema/children', thema_buscar: '/thema/search', thema_validar: '/thema/validate' };
  for (const [name, path] of Object.entries(tools)) {
    const tool = byName(name);
    assert.equal(tool.type, 'n8n-nodes-base.httpRequestTool');
    assert.ok(tool.parameters.url.endsWith(path), name);
    assert.ok(tool.parameters.toolDescription.length > 40, name);
    assert.match(JSON.stringify(tool.parameters), /\$fromAI\(/, name);
    assert.deepEqual(feeds(name, 'ai_tool'), ['Clasificador Thema']);
  }

  const parser = byName('Salida Thema');
  assert.equal(parser.parameters.schemaType, 'manual');
  assert.deepEqual(JSON.parse(parser.parameters.inputSchema), themaClassificationSchema);
  assert.deepEqual(feeds('Salida Thema', 'ai_outputParser'), ['Clasificador Thema']);
});

test('guarda con la huella del contexto y resume fallos sin perder libros', () => {
  const save = byName('Guardar en Directus');
  assert.equal(save.parameters.method, 'POST');
  assert.match(save.parameters.url, /\$\('Pedir contexto'\)\.item\.json\.book_id/);
  assert.match(save.parameters.jsonBody, /source_hash: \$\('Pedir contexto'\)\.item\.json\.source_hash/);
  assert.match(save.parameters.jsonBody, /classification: \$json\.output \}/);
  assert.equal(save.parameters.options.response.response.neverError, true);
  assert.deepEqual(next('Clasificador Thema'), ['¿Agente respondió?']);
  assert.deepEqual(next('¿Agente respondió?', 0), ['Guardar en Directus']);
  assert.deepEqual(next('Guardar en Directus'), ['Evaluar resultado']);
  assert.deepEqual(next('¿Sin fallos?', 0), ['Registrar éxito']);
  assert.deepEqual(next('¿Sin fallos?', 1), ['Detener con error']);

  const contexts = [{ book_id: 'a', isbn13: '1' }, { book_id: 'b', isbn13: '2' }];
  const responses = [
    { json: { statusCode: 200, body: { created: [{ subject_code: 'FV' }, { subject_code: '3MN' }] } } },
    { json: { statusCode: 422, body: { error: 'Clasificación no válida.', errors: ['main: ZZZ no existe'] } } }
  ];
  const [{ json: summary }] = run('Evaluar resultado', {
    $input: { all: () => responses },
    $: (name) => {
      assert.equal(name, 'Pedir contexto');
      return { itemMatching: (index) => ({ json: contexts[index] }) };
    }
  });
  assert.equal(summary.ok, false);
  assert.equal(summary.total, 2);
  assert.equal(summary.failed, 1);
  assert.deepEqual(summary.results[0], { book_id: 'a', isbn13: '1', ok: true, status: 200, created: ['FV', '3MN'], errors: [] });
  assert.deepEqual(summary.results[1].errors, ['main: ZZZ no existe']);
});

test('el Dockerfile empaqueta el flujo 04 para el arranque seguro', async () => {
  const dockerfile = await readFile(new URL('../../Dockerfile', import.meta.url), 'utf8');
  assert.match(dockerfile, /^COPY workflows\/04-thema-clasificacion\.json \/opt\/libreria-onix\/04-thema-clasificacion\.json$/m);
});

// Evalúa la expresión del IF tal como la escribe n8n: «={{ ... }}».
const answered = (json) => vm.runInNewContext(
  byName('¿Agente respondió?').parameters.conditions.conditions[0].leftValue.replace(/^=\{\{([\s\S]*)\}\}$/, '$1'),
  { $json: json }
);

test('sin salida del agente no se llama a onix-sync y el error llega al resumen', () => {
  assert.equal(byName('Clasificador Thema').onError, 'continueRegularOutput');
  assert.deepEqual(next('¿Agente respondió?', 1), ['Evaluar resultado']);
  assert.equal(answered({ output: { main: { code: 'FV' }, qualifiers: [] } }), true);
  for (const json of [{ error: '401 invalid x-api-key' }, { output: null }, { output: 'texto' }, { output: [] }, {}]) {
    assert.equal(answered(json), false, JSON.stringify(json));
  }

  const contexts = [{ book_id: 'a', isbn13: '1' }, { book_id: 'b', isbn13: '2' }, { book_id: 'c', isbn13: '3' }];
  const [{ json: summary }] = run('Evaluar resultado', {
    $input: { all: () => [
      { json: { error: '401 {"type":"error","error":{"type":"authentication_error"}}' } },
      { json: { error: { message: 'The model "claude-sonnet-5-5" was not found' } } },
      { json: { output: null } }
    ] },
    $: () => ({ itemMatching: (index) => ({ json: contexts[index] }) })
  });
  assert.equal(summary.ok, false);
  assert.equal(summary.failed, 3);
  assert.deepEqual(summary.results.map((result) => result.status), [0, 0, 0]);
  assert.deepEqual(summary.results.map((result) => result.errors[0]), [
    'agente: 401 {"type":"error","error":{"type":"authentication_error"}}',
    'agente: The model "claude-sonnet-5-5" was not found',
    'agente: el agente no devolvió una clasificación'
  ]);
  assert.equal(summary.results[2].isbn13, '3');
});

test('el resumen conserva el libro aunque falte el contexto emparejado', () => {
  const [{ json: summary }] = run('Evaluar resultado', {
    $input: { all: () => [
      { json: { statusCode: 409, body: { book_id: 'z', error: 'La sinopsis cambió.' } } },
      { json: { statusCode: 200 } },
      { json: { error: { description: 'detalle' } } },
      { json: { error: { code: 7 } } }
    ] },
    $: () => ({ itemMatching: () => undefined })
  });
  assert.deepEqual(summary.results[0], { book_id: 'z', isbn13: null, ok: false, status: 409, created: [], errors: ['La sinopsis cambió.'] });
  assert.deepEqual(summary.results[1].errors, []);
  assert.deepEqual(summary.results[2].errors, ['agente: detalle']);
  assert.deepEqual(summary.results[3].errors, ['agente: {"code":7}']);
});
