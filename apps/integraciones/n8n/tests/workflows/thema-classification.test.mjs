import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

// The QA tools image puts the catalog in /app and exposes its sources through
// /app/apps/catalogo-libros/src for the integration scripts.
const catalogSibling = new URL('../../../../catalogo-libros/', import.meta.url);
const catalog = existsSync(catalogSibling)
  ? catalogSibling
  : new URL('../../../../apps/catalogo-libros/', import.meta.url);
const { themaClassificationSchema } = await import(new URL('src/thema-prompt.mjs', catalog));
const { themaWebhookPath } = await import(new URL('src/thema-webhook-flow.mjs', catalog));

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
  assert.deepEqual(next('Libros pendientes'), ['Validar páginas del lote']);
  assert.deepEqual(next('Validar páginas del lote'), ['Separar libros']);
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

test('el lote manual recorre todas las páginas y exige la API de libros sin Thema', () => {
  const params = byName('Libros pendientes').parameters;
  assert.deepEqual(params.queryParameters.parameters, [
    { name: 'limit', value: '200' }, { name: 'missing_only', value: '1' },
  ]);
  const pagination = params.options.pagination.pagination;
  assert.equal(pagination.paginationMode, 'updateAParameterInEachRequest');
  assert.equal(pagination.paginationCompleteWhen, 'other');
  const expectedAfter = (body) => vm.runInNewContext(
    pagination.parameters.parameters[0].value.slice(3, -2), { $response: body ? { body } : undefined },
  );
  const shouldStop = (body) => vm.runInNewContext(
    pagination.completeExpression.slice(3, -2), { $response: { body } },
  );
  assert.equal(expectedAfter(undefined), '');
  assert.equal(expectedAfter({ next_cursor: '200' }), '200');
  assert.equal(shouldStop({ items: [], next_cursor: '400' }), false);
  assert.equal(shouldStop({ items: [], next_cursor: null }), true);

  const first = Array.from({ length: 200 }, (_, i) => ({ book_id: String(i) }));
  const pages = [
    { json: { mode: 'missing-only', items: first, next_cursor: '200' } },
    { json: { mode: 'missing-only', items: [], next_cursor: '400' } },
    { json: { mode: 'missing-only', items: [first[0], { book_id: '200' }], next_cursor: null } },
  ];
  const verified = run('Validar páginas del lote', { $input: { all: () => pages } });
  const books = run('Separar libros', { $input: { all: () => verified } });
  assert.equal(books.length, 201);
  assert.deepEqual(books.at(-1).json, { book_id: '200', isbn13: null, missing_only: true });
  assert.ok(books.every((book) => book.json.missing_only === true));
  assert.throws(() => run('Validar páginas del lote', {
    $input: { all: () => [{ json: { items: first } }] },
  }), /requiere la API/);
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
  assert.equal(byName('Pedir contexto').onError, 'continueRegularOutput');
  assert.match(byName('Pedir contexto').parameters.url, /\/thema\/books\/\{\{ encodeURIComponent\(\$json\.book_id\) \}\}\/context$/);
  assert.deepEqual(next('Pedir contexto'), ['¿Necesita clasificación?']);
  assert.deepEqual(next('¿Necesita clasificación?', 0), ['Clasificador Thema']);
  assert.deepEqual(next('¿Necesita clasificación?', 1), ['Registrar resultado del libro']);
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
  assert.equal(model.typeVersion, 1.5);
  assert.deepEqual(model.parameters.model, { __rl: true, mode: 'id', value: 'claude-haiku-5-5' });
  assert.equal(model.parameters.options.thinkingMode, 'disabled');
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

test('acepta objetos y JSON serializado, y conserva fallos del agente sin enviarlos a Directus', () => {
  const classification = { main: { code: 'FV', confidence: 0.9, rationale: 'Novela histórica.' }, qualifiers: [] };
  let manual = false;
  let missingOnly;
  const $ = (name) => ({
    first(branchIndex, runIndex) {
      assert.equal(runIndex, -1);
      if (name === 'Procesar un libro') {
        assert.equal(branchIndex, 1);
        return { json: { missing_only: manual } };
      }
      assert.equal(name, 'Pedir contexto');
      assert.equal(branchIndex, 0);
      return { json: { book_id: 'libro-actual', source_hash: 'huella-actual', missing_only: missingOnly } };
    },
  });
  for (const output of [classification, JSON.stringify(classification)]) {
    assert.deepEqual(run('Preparar clasificación', { $json: { output }, $ }), {
      json: { book_id: 'libro-actual', request_body: { source_hash: 'huella-actual', classification } },
    });
  }
  manual = true;
  assert.match(run('Preparar clasificación', { $json: { output: classification }, $ }).json.error,
    /no confirmó el modo/);
  missingOnly = true;
  assert.deepEqual(run('Preparar clasificación', { $json: { output: classification }, $ }), {
    json: { book_id: 'libro-actual', request_body: {
      source_hash: 'huella-actual', classification, missing_only: true,
    } },
  });
  for (const input of [{ output: '{' }, { output: '[]' }, { output: null }, {}]) {
    assert.match(run('Preparar clasificación', { $json: input }).json.error, /agente Thema/);
  }
  assert.deepEqual(run('Preparar clasificación', { $json: { error: 'Proveedor temporalmente indisponible' } }), {
    json: { error: 'Proveedor temporalmente indisponible' }
  });
  assert.deepEqual(next('Clasificador Thema'), ['Preparar clasificación']);
  assert.deepEqual(next('Preparar clasificación'), ['¿Hay clasificación?']);
  assert.deepEqual(next('¿Hay clasificación?'), ['Guardar en Directus']);
  assert.deepEqual(next('¿Hay clasificación?', 1), ['Registrar resultado del libro']);
});

test('guarda cada libro con su huella antes de pasar al siguiente', () => {
  const loop = byName('Procesar un libro');
  assert.equal(loop.type, 'n8n-nodes-base.splitInBatches');
  assert.equal(loop.typeVersion, 3);
  assert.equal(loop.parameters.batchSize, 1);
  assert.deepEqual(next('Separar libros'), ['Procesar un libro']);
  assert.deepEqual(next('Procesar un libro', 0), ['Evaluar resultado']);
  assert.deepEqual(next('Procesar un libro', 1), ['Pedir contexto']);

  const save = byName('Guardar en Directus');
  assert.equal(save.parameters.method, 'POST');
  assert.match(save.parameters.url, /encodeURIComponent\(\$json\.book_id\)/);
  assert.equal(save.parameters.jsonBody, '={{ $json.request_body }}');
  assert.equal(save.parameters.options.response.response.neverError, true);
  assert.equal(save.onError, 'continueRegularOutput');
  assert.deepEqual(next('Guardar en Directus'), ['Registrar resultado del libro']);
  assert.deepEqual(next('Registrar resultado del libro'), ['Procesar un libro']);
});

test('resume todos los libros y conserva sus omisiones y errores', () => {
  assert.deepEqual(next('¿Sin fallos?', 0), ['Registrar éxito']);
  assert.deepEqual(next('¿Sin fallos?', 1), ['Detener con error']);

  const responses = [
    { statusCode: 200, body: { created: [{ subject_code: 'FV' }, { subject_code: '3MN' }] } },
    { statusCode: 422, body: { error: 'Clasificación no válida.', errors: ['main: ZZZ no existe'] } },
    { needs_classification: false, skip_reason: 'principal-manual' },
    { error: { message: 'Tiempo de espera' } },
    { statusCode: 200, body: { needs_classification: false, skip_reason: 'thema-existente' } },
  ];
  const results = responses.map(($json, index) => run('Registrar resultado del libro', {
    $json,
    $: (name) => ({
      first(branchIndex, runIndex) {
        assert.equal(runIndex, -1);
        if (name === 'Procesar un libro') {
          assert.equal(branchIndex, 1);
          return { json: { book_id: String(index), isbn13: String(index + 1) } };
        }
        assert.equal(name, 'Pedir contexto');
        assert.equal(branchIndex, 0);
        return { json: {} };
      },
    }),
  }));
  const [{ json: summary }] = run('Evaluar resultado', {
    $input: { all: () => results },
  });
  assert.equal(summary.ok, false);
  assert.equal(summary.total, 5);
  assert.equal(summary.failed, 2);
  assert.equal(summary.skipped, 2);
  assert.deepEqual(summary.results[0], { book_id: '0', isbn13: '1', ok: true, status: 200, created: ['FV', '3MN'], errors: [] });
  assert.deepEqual(summary.results[1].errors, ['main: ZZZ no existe']);
  assert.equal(summary.results[2].reason, 'principal-manual');
  assert.deepEqual(summary.results[3].errors, ['Tiempo de espera']);
  assert.equal(summary.results[4].reason, 'thema-existente');
});

test('el Dockerfile empaqueta el flujo 04 para el arranque seguro', async () => {
  const dockerfile = await readFile(new URL('../../Dockerfile', import.meta.url), 'utf8');
  assert.match(dockerfile, /^COPY workflows\/04-thema-clasificacion\.json \/opt\/libreria-onix\/04-thema-clasificacion\.json$/m);
});
