import assert from 'node:assert/strict';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const load = async (name) => JSON.parse(await readFile(
  new URL(`../../workflows/${name}`, import.meta.url),
  'utf8'
));

test('flow01 se activa por webhook autenticado y nunca por temporizador', async () => {
  const workflow = await load('01-onix-a-akeneo.json');
  const trigger = workflow.nodes.find((node) => node.name === 'Webhook Directus');
  const validator = workflow.nodes.find((node) => node.name === 'Validar evento Directus');
  const sync = workflow.nodes.find((node) => node.name === 'Sincronizar a Akeneo');
  assert.ok(trigger);
  assert.equal(trigger.type, 'n8n-nodes-base.webhook');
  assert.equal(trigger.parameters.httpMethod, 'POST');
  assert.equal(trigger.parameters.path, 'onix-directus-akeneo-v1');
  assert.equal(trigger.parameters.responseMode, 'lastNode');
  assert.ok(validator);
  assert.match(validator.parameters.jsCode, /DIRECTUS_WEBHOOK_SECRET/);
  assert.match(validator.parameters.jsCode, /items\.create/);
  assert.match(validator.parameters.jsCode, /items\.update/);
  assert.match(validator.parameters.jsCode, /collectionPrefix/);
  assert.match(validator.parameters.jsCode, /normalizedEvent/);
  assert.ok(sync);
  assert.equal(sync.parameters.url, '={{ $env.ONIX_SYNC_URL }}/sync/products/async');
  assert.equal(sync.parameters.options.timeout, 15000);
  assert.doesNotMatch(sync.parameters.jsonBody, /withCovers|media-files|onix_cover\b/);
  const evaluator = workflow.nodes.find((node) => node.name === 'Evaluar sincronización');
  assert.match(evaluator.parameters.jsCode, /statusCode === 202/);
  assert.match(evaluator.parameters.jsCode, /respuesta\.accepted === true/);
  assert.equal(workflow.nodes.some((node) => node.type === 'n8n-nodes-base.scheduleTrigger'), false);
  assert.equal(JSON.stringify(workflow).includes('Cada 15 minutos'), false);
});

test('normaliza el nombre de evento que Directus entrega al webhook', async () => {
  const workflow = await load('01-onix-a-akeneo.json');
  const source = workflow.nodes.find(
    (node) => node.name === 'Validar evento Directus'
  ).parameters.jsCode;
  const execute = new Function('$json', '$env', source);
  const [result] = execute({
    headers: { 'x-onix-webhook-secret': 'test-secret' },
    body: {
      event: 'books.items.update',
      collection: 'books',
      keys: ['book-id'],
      payload: { active: true }
    }
  }, { DIRECTUS_WEBHOOK_SECRET: 'test-secret' });

  assert.equal(result.json.sourceEvent.event, 'books.items.update');
  assert.equal(result.json.sourceEvent.normalizedEvent, 'items.update');
  assert.equal(result.json.isbns, null);
});

test('envía los identificadores de materias al activar la cola durable', async () => {
  const workflow = await load('01-onix-a-akeneo.json');
  const validate = workflow.nodes.find(node => node.name === 'Validar evento Directus');
  const request = workflow.nodes.find(node => node.name === 'Sincronizar a Akeneo');
  const execute = new Function('$json', '$env', validate.parameters.jsCode);
  const env = { DIRECTUS_WEBHOOK_SECRET: 'test-secret', ONIX_DURABLE_THEMA: 'true' };
  const headers = { 'x-onix-webhook-secret': 'test-secret' };
  const event = { event: 'book_subjects.items.create', collection: 'book_subjects', key: 'a', keys: ['a', 'b'] };
  const run = (body, settings = env) => execute({ headers, body }, settings)[0].json;
  const jsonBody = new Function('$json', `return (${request.parameters.jsonBody.slice(3, -2)});`);
  assert.deepEqual(JSON.parse(jsonBody(run(event))), { since: null, book_subject_ids: ['a', 'b'] });
  assert.deepEqual(JSON.parse(jsonBody(run({ ...event, key: null, keys: null }))),
    { since: null, book_subject_ids: [] });
  assert.deepEqual(JSON.parse(jsonBody(run({
    ...event, event: 'items.update', payload: { book_id: 'new-parent' }
  }))), { since: null, book_subject_ids: [] });
  assert.deepEqual(JSON.parse(jsonBody(run(event, { ...env, ONIX_DURABLE_THEMA: 'false' }))), { since: null });
  assert.deepEqual(JSON.parse(jsonBody(run({
    collection: 'books', event: 'items.update', payload: { isbn13: '9788410171015' }
  }))), { since: null, isbns: ['9788410171015'] });
});

test('flow02 está retirado y no puede enviar datos a Medusa', async () => {
  const workflow = await load('02-akeneo-a-medusa.json');
  assert.equal(workflow.active, false);
  assert.match(workflow.name, /RETIRADO/);
  assert.equal(workflow.nodes.some((node) => node.type === 'n8n-nodes-base.scheduleTrigger'), false);
  assert.equal(workflow.nodes.some((node) => node.type === 'n8n-nodes-base.httpRequest'), false);
  assert.equal(JSON.stringify(workflow).includes('MEDUSA_BASE_URL'), false);
});

test('flow06 reenvía el cuerpo verificado a la única ruta de Medusa con su token de servicio', async () => {
  const workflow = await load('06-akeneo-medusa-events.json');
  const [trigger, verifier, match, relay, , , reject] = workflow.nodes;
  const destinations = node => workflow.connections[node.name].main.map(output => output.map(({ node }) => node));
  assert.equal(workflow.id, 'LibreriaAkeneoMedusaEvents');
  assert.equal(workflow.name, '06 · Eventos de Akeneo a Medusa');
  assert.equal(workflow.active, false);
  assert.equal(workflow.settings.saveDataSuccessExecution, 'none');
  assert.equal(workflow.settings.saveDataErrorExecution, 'none');
  assert.equal(workflow.settings.saveManualExecutions, false);
  assert.equal(workflow.settings.saveExecutionProgress, false);
  assert.equal(trigger.type, 'n8n-nodes-base.webhook');
  assert.deepEqual(trigger.parameters, {
    httpMethod: 'POST', path: 'akeneo-medusa-events-v1', responseMode: 'responseNode', options: { rawBody: true }
  });
  assert.equal(relay.type, 'n8n-nodes-base.httpRequest');
  assert.equal(relay.parameters.method, 'POST');
  assert.equal(relay.parameters.sendBody, true);
  assert.equal(relay.parameters.contentType, 'binaryData');
  assert.equal(relay.parameters.inputDataFieldName, 'data');
  assert.equal(relay.parameters.options.redirect.redirect.followRedirects, false);
  assert.equal(relay.parameters.options.sendCredentialsOnCrossOriginRedirect, false);
  assert.deepEqual(relay.parameters.options.response.response, { neverError: true, fullResponse: true });
  assert.equal(relay.onError, 'continueRegularOutput');
  assert.deepEqual(destinations(trigger), [[verifier.name]]);
  assert.equal(verifier.type, 'n8n-nodes-base.code');
  assert.equal(verifier.onError, 'continueErrorOutput');
  assert.deepEqual(destinations(verifier), [[match.name], [reject.name]]);
  assert.equal(match.type, 'n8n-nodes-base.if');
  assert.equal(match.parameters.conditions.conditions[0].leftValue, '={{ $json.statusCode === 200 }}');
  assert.deepEqual(destinations(match), [[relay.name], [reject.name]]);
  assert.doesNotMatch(JSON.stringify(relay), /AKENEO_NATIVE_WEBHOOK_SECRET|x-akeneo-request|"credentials"|jsonBody/i);

  const destination = new Function('$env', `return (${relay.parameters.url.slice(3, -2)});`);
  assert.equal(destination({ MEDUSA_BASE_URL: 'http://medusa:9000/' }), 'http://medusa:9000/admin/akeneo/webhook');
  assert.equal(destination({ MEDUSA_BASE_URL: 'http://medusa:9000' }), 'http://medusa:9000/admin/akeneo/webhook');

  const incoming = { headers: { authorization: 'ignore', 'x-akeneo-request-signature': 'ignore' } };
  const env = { AKENEO_MEDUSA_INGEST_TOKEN: 'qa-ingest-only' };
  const forwardedHeaders = relay.parameters.headerParameters.parameters.map(({ name, value }) => [
    name, new Function('$json', '$env', `return (${value.slice(3, -2)});`)(incoming, env)
  ]);
  assert.deepEqual(forwardedHeaders, [['Authorization', 'Bearer qa-ingest-only']]);
});

test('flow06 verifica la firma y vigencia sobre los bytes originales, incluida la prueba vacía', async () => {
  const workflow = await load('06-akeneo-medusa-events.json');
  const verifier = workflow.nodes.find(node => node.name === 'Verificar firma de Akeneo');
  const run = new Function('$env', '$input', 'require', 'Date',
    `return (async function () { ${verifier.parameters.jsCode}\n}).call(this);`);
  const env = {
    AKENEO_NATIVE_WEBHOOK_SECRET: 'qa-native-only',
    AKENEO_MEDUSA_INGEST_TOKEN: 'qa-ingest-only',
    MEDUSA_BASE_URL: 'http://medusa:9000'
  };
  const now = 1797243000;
  const original = Buffer.from('{ "title": "Árbol • 漢字",\n "ok":true }');
  const fixture = (body, timestamp = String(now), receivedBody = body) => ({
    json: {
      headers: {
        'x-akeneo-request-signature': createHmac('sha256', env.AKENEO_NATIVE_WEBHOOK_SECRET)
          .update(`${timestamp}.`).update(body).digest('hex'),
        'x-akeneo-request-timestamp': timestamp
      }
    },
    binary: { data: { data: receivedBody.toString('base64'), mimeType: 'application/json' } }
  });
  const verify = (item, runtime = env, helpers = {}) => run.call(
    { helpers }, runtime, { first: () => item },
    module => {
      assert.equal(module, 'crypto');
      return { createHmac, timingSafeEqual };
    },
    { now: () => now * 1000 }
  );
  const normal = fixture(original);
  normal.json.headers['x-akeneo-request-signature'] = normal.json.headers['x-akeneo-request-signature'].toUpperCase();
  const empty = fixture(Buffer.alloc(0));
  for (const item of [normal, empty, fixture(original, String(now - 300)), fixture(original, String(now + 300))]) {
    assert.deepEqual(await verify(item), [{ json: { statusCode: 200 }, binary: item.binary }]);
  }
  const persisted = fixture(original);
  persisted.binary.data = { id: 'filesystem-v2:synthetic', data: 'filesystem-v2', mimeType: 'application/json' };
  assert.deepEqual(await verify(persisted, env, {
    getBinaryDataBuffer: async (index, field) => {
      assert.equal(index, 0);
      assert.equal(field, 'data');
      return original;
    }
  }), [{ json: { statusCode: 200 }, binary: persisted.binary }]);

  for (const item of [
    fixture(original, String(now - 301)), fixture(original, String(now + 301)), fixture(original, `+${now}`),
    fixture(original, String(now), Buffer.from(JSON.stringify(JSON.parse(original)))),
    { ...normal, binary: undefined }
  ]) assert.deepEqual(await verify(item), [{ json: { statusCode: 401 } }]);

  for (const headers of [
    {},
    { ...normal.json.headers, 'x-akeneo-request-signature': ['a'.repeat(64)] },
    { ...normal.json.headers, 'x-akeneo-request-signature': 'a'.repeat(63) },
    { ...normal.json.headers, 'x-akeneo-request-timestamp': [String(now)] },
    { ...normal.json.headers, 'content-encoding': 'gzip' }
  ]) assert.deepEqual(await verify({ ...normal, json: { headers } }), [{ json: { statusCode: 401 } }]);

  for (const name of Object.keys(env)) {
    assert.deepEqual(await verify(normal, { ...env, [name]: '' }), [{ json: { statusCode: 503 } }]);
  }
});

test('flow06 expone el estado y el recibo de Medusa sin cabeceras ni errores internos', async () => {
  const workflow = await load('06-akeneo-medusa-events.json');
  const [, , , relay, response, failure, reject] = workflow.nodes;
  assert.equal(response.type, 'n8n-nodes-base.respondToWebhook');
  assert.equal(failure.type, response.type);
  assert.equal(reject.type, response.type);
  assert.deepEqual(workflow.connections[relay.name].main.map(output => output.map(({ node }) => node)), [
    [workflow.nodes[7].name]
  ]);
  assert.deepEqual(workflow.connections[workflow.nodes[7].name].main.map(output => output.map(({ node }) => node)), [
    [workflow.nodes[8].name], [failure.name]
  ]);
  assert.deepEqual(workflow.connections[workflow.nodes[8].name].main.map(output => output.map(({ node }) => node)), [
    [relay.name], [response.name]
  ]);
  const evaluate = (expression, response) => new Function('$json', `return (${expression.slice(3, -2)});`)(response);
  const body = data => evaluate(response.parameters.responseBody, data);
  const status = data => evaluate(response.parameters.options.responseCode, data);
  for (const [statusCode, receipt] of [
    [200, { ok: true }],
    [200, { accepted: 0, duplicates: 0 }],
    [202, { accepted: 1, duplicates: 0 }],
    [202, { accepted: 0, duplicates: 1 }],
  ]) {
    const upstream = { statusCode, body: { ...receipt, private: 'ignore' }, headers: { cookie: 'ignore' } };
    assert.equal(status(upstream), statusCode);
    assert.deepEqual(body(upstream), receipt);
  }
  const sanitizedError = { message: 'Medusa no confirmó el evento de Akeneo.' };
  for (const statusCode of [401, 422, 503]) {
    const upstream = { statusCode, body: { message: 'interno' } };
    assert.equal(status(upstream), statusCode);
    assert.deepEqual(body(upstream), sanitizedError);
  }
  for (const upstream of [
    {},
    { statusCode: 200, body: '<html>Proxy</html>' },
    { statusCode: 200, body: { accepted: 1, duplicates: 0 } },
    { statusCode: 202, body: { ok: true } },
    { statusCode: 202, body: { accepted: 'interno', duplicates: 0 } },
    { statusCode: 202, body: { accepted: -1, duplicates: 2 } },
    { statusCode: 202, body: { accepted: 0.5, duplicates: 1 } },
    { statusCode: 202, body: { accepted: 0, duplicates: 0 } },
    { statusCode: 204 },
    { statusCode: 302 },
  ]) {
    assert.equal(status(upstream), 502);
    assert.deepEqual(body(upstream), sanitizedError);
  }
  assert.equal(failure.parameters.options.responseCode, 502);
  assert.deepEqual(JSON.parse(failure.parameters.responseBody), { message: 'Medusa no está disponible.' });
  const rejectedStatus = data => evaluate(reject.parameters.options.responseCode, data);
  const rejectedBody = data => evaluate(reject.parameters.responseBody, data);
  assert.equal(rejectedStatus({ statusCode: 401 }), 401);
  assert.deepEqual(rejectedBody({ statusCode: 401 }), { message: 'Firma de Akeneo inválida.' });
  for (const data of [{ statusCode: 503 }, { error: 'interno' }]) {
    assert.equal(rejectedStatus(data), 503);
    assert.deepEqual(rejectedBody(data), { message: 'Verificación de Akeneo no disponible.' });
  }
});

test('flow07 conserva el snapshot absoluto y elige un destino y credencial fijos por librería', async () => {
  const workflow = await load('07-erpnext-book-inventory.json');
  const [trigger, validator, choose, literaria, filosofica, , rejected] = workflow.nodes;
  const incoming = (body) => new Function('$json', validator.parameters.jsCode)({ body })[0].json;
  const evaluate = (expression, json, env = {}) => new Function('$json', '$env',
    `return (${expression.slice(3, -2)});`)(json, env);
  const destination = (relay, body) => evaluate(relay.parameters.url, body, {
    ERP_INVENTORY_MEDUSA_LITERARIA_URL: 'http://literaria:9000/',
    ERP_INVENTORY_MEDUSA_FILOSOFICA_URL: 'http://filosofica:9000',
  });

  assert.equal(workflow.id, 'LibreriaErpInventory07');
  assert.equal(workflow.name, '07 · Precios e inventario ERPNext a Medusa');
  assert.equal(workflow.active, false);
  assert.equal(trigger.type, 'n8n-nodes-base.webhook');
  assert.deepEqual(trigger.parameters, {
    httpMethod: 'POST', path: 'erpnext-book-inventory-v1', authentication: 'headerAuth', responseMode: 'responseNode', options: {}
  });
  assert.equal(trigger.credentials.httpHeaderAuth.id, 'ErpInventoryIngress07');
  assert.equal(choose.type, 'n8n-nodes-base.switch');
  assert.equal(choose.parameters.numberOutputs, 7);
  assert.equal(workflow.connections[trigger.name].main[0][0].node, validator.name);
  assert.equal(workflow.connections[validator.name].main[0][0].node, choose.name);
  assert.deepEqual(workflow.connections[choose.name].main.map(output => output[0].node), [
    literaria.name, filosofica.name, rejected.name,
    'Consultar Literaria', 'Consultar Filosófica', 'Consultar Segundazo', 'Consultar origen anterior'
  ]);
  assert.equal(literaria.credentials.httpHeaderAuth.id, 'ErpInventoryLiteraria07');
  assert.equal(filosofica.credentials.httpHeaderAuth.id, 'ErpInventoryFilosofica07');
  assert.equal(rejected.parameters.options.responseCode, 422);

  const isbn = '9788433980830';
  const standard = (bookstore_id, sku) => ({ bookstore_id, snapshot_kind: 'standard', snapshot: {
    bookstore_id, book_condition: 'new', isbn, sku, mode: 'hybrid', stocked_quantity: 0, approved_price: 42500.25,
    original_price_reference: { currency: 'EUR', amount: 15.99, cop_per_unit: 4600.15, rate_date: '2026-12-14' }
  } });
  const lit = standard('literaria', isbn);
  const fil = standard('filosofica', `filosofica-${isbn}`);
  const local = { bookstore_id: 'literaria', snapshot_kind: 'local', snapshot: {
    isbn, approved_price_cop: 38500.1, stocked_quantity: 3, acknowledged_fulfilled_quantity: 24
  } };
  for (const [request, index, relay, url] of [
    [lit, 0, literaria, 'http://literaria:9000/admin/erpnext/snapshot'],
    [local, 0, literaria, 'http://literaria:9000/admin/erpnext/local-snapshot'],
    [fil, 1, filosofica, 'http://filosofica:9000/admin/erpnext/snapshot'],
    [standard('filosofica', ''), 1, filosofica, 'http://filosofica:9000/admin/erpnext/snapshot'],
  ]) {
    const mapped = incoming({ ...request, url: 'http://ignore.invalid' });
    assert.deepEqual(mapped, request);
    assert.equal(evaluate(choose.parameters.output, mapped), index);
    assert.equal(destination(relay, mapped), url);
    assert.deepEqual(JSON.parse(evaluate(relay.parameters.jsonBody, mapped)), request.snapshot);
  }

  for (const invalid of [
    {}, null, { ...local, snapshot: [] }, { ...local, bookstore_id: 'filosofica' },
    { ...local, snapshot: { ...local.snapshot, bookstore_id: 'filosofica' } },
    { ...lit, snapshot_kind: '../snapshot' }, { ...lit, bookstore_id: 'segundazo-libros' },
    { ...lit, snapshot: fil.snapshot }, standard('literaria', `filosofica-${isbn}`),
    { ...lit, snapshot: { ...lit.snapshot, book_condition: 'used' } }
  ]) {
    const mapped = incoming(invalid);
    assert.equal(evaluate(choose.parameters.output, mapped), 2);
    assert.deepEqual(mapped, {});
  }
});

test('flow07 devuelve el resultado nativo y el mismo estado sin guardar ejecuciones ni repetir el snapshot', async () => {
  const workflow = await load('07-erpnext-book-inventory.json');
  const [, , , literaria, filosofica, response, , failure] = workflow.nodes;
  assert.equal(workflow.settings.saveDataSuccessExecution, 'none');
  assert.equal(workflow.settings.saveDataErrorExecution, 'none');
  assert.equal(workflow.settings.saveManualExecutions, false);
  assert.equal(workflow.settings.saveExecutionProgress, false);
  for (const relay of [literaria, filosofica]) {
    assert.equal(relay.type, 'n8n-nodes-base.httpRequest');
    assert.equal(relay.parameters.method, 'POST');
    assert.equal(relay.parameters.authentication, 'genericCredentialType');
    assert.equal(relay.parameters.genericAuthType, 'httpHeaderAuth');
    assert.equal(relay.parameters.sendBody, true);
    assert.equal(relay.parameters.options.timeout, 38000);
    assert.equal(relay.parameters.options.redirect.redirect.followRedirects, false);
    assert.equal(relay.parameters.options.sendCredentialsOnCrossOriginRedirect, false);
    assert.deepEqual(relay.parameters.options.response.response, { neverError: true, fullResponse: true });
    assert.notEqual(relay.retryOnFail, true);
    assert.equal(relay.onError, 'continueErrorOutput');
    assert.deepEqual(workflow.connections[relay.name].main.map(output => output[0].node), [response.name, failure.name]);
  }
  const evaluate = (expression, json) => new Function('$json', `return (${expression.slice(3, -2)});`)(json);
  for (const [statusCode, body] of [
    [200, { result: { status: 'ready', inventoryItemId: 'iitem_fixture' } }],
    [401, { type: 'unauthorized', message: 'Unauthorized' }],
    [409, { code: 'bookstore_mismatch', message: 'Librería rechazada' }],
    [422, { message: 'Snapshot inválido' }],
    [503, { message: 'Inventario local pendiente de activar' }],
  ]) {
    const upstream = { statusCode, body, headers: { cookie: 'ignore' } };
    assert.equal(evaluate(response.parameters.options.responseCode, upstream), statusCode);
    assert.deepEqual(JSON.parse(evaluate(response.parameters.responseBody, upstream)), body);
  }
  assert.equal(failure.parameters.options.responseCode, 502);
  assert.deepEqual(JSON.parse(failure.parameters.responseBody), { message: 'Medusa no está disponible.' });
});

test('ningún workflow activo conoce fotos, logos o biografías de autor', async () => {
  const workflow = await load('01-onix-a-akeneo.json');
  const source = JSON.stringify(workflow);
  for (const retired of [
    'onix_cover',
    'onix_author_photo_url',
    'onix_publisher_logo_url',
    'onix_author_bio'
  ]) {
    assert.equal(source.includes(retired), false, `${retired} reapareció en n8n`);
  }
});

test('la imagen productiva de n8n está fijada y Railway comprueba healthz', async () => {
  const dockerfile = await readFile(new URL('../../Dockerfile', import.meta.url), 'utf8');
  const railway = JSON.parse(await readFile(new URL('../../railway.json', import.meta.url), 'utf8'));
  assert.match(dockerfile, /^FROM docker\.io\/n8nio\/n8n:2\.35\.3@sha256:[a-f0-9]{64}$/m);
  assert.match(dockerfile, /^ENV NODE_FUNCTION_ALLOW_BUILTIN=crypto$/m);
  assert.doesNotMatch(dockerfile, /n8nio\/n8n:latest/);
  assert.match(dockerfile, /^COPY workflows\/07-erpnext-book-inventory\.json \/opt\/libreria-onix\/07-erpnext-book-inventory\.json$/m);
  assert.equal(railway.deploy.healthcheckPath, '/healthz');
  assert.equal(railway.deploy.healthcheckTimeout, 120);
});

const splitEnv = {
  MEDUSA_SPLIT_STORES: 'literaria,filosofica,segundazo-libros',
  MEDUSA_BASE_URL: 'http://shared:9000',
  ERP_INVENTORY_MEDUSA_LITERARIA_URL: 'https://lit.invalid',
  ERP_INVENTORY_MEDUSA_FILOSOFICA_URL: 'https://fil.invalid',
  SEGUNDAZO_MEDUSA_URL: 'https://used.invalid',
  AKENEO_NATIVE_WEBHOOK_SECRET: 'test-fixture',
  AKENEO_MEDUSA_INGEST_TOKEN: 'qa-shared',
  AKENEO_MEDUSA_INGEST_TOKEN_LITERARIA: 'qa-lit',
  AKENEO_MEDUSA_INGEST_TOKEN_FILOSOFICA: 'qa-fil',
  AKENEO_MEDUSA_INGEST_TOKEN_SEGUNDAZO: 'qa-used'
};
const expression = (code, json, env) => new Function('$json', '$env', 'return (' + code.slice(3, -2) + ')')(json, env);

test('06 solo distribuye bytes firmados a orígenes únicos y exige todos los recibos', async () => {
  const { nodes } = await load('06-akeneo-medusa-events.json');
  const [, verifier, , http, , , , aggregate] = nodes;
  const run = new Function('$env', '$input', 'require', 'return (async () => {' + verifier.parameters.jsCode + '})()');
  const dispatch = (env, raw = '{"events":[],"originKey":"OTHER"}', tamper = false) => {
    const stamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac('sha256', splitEnv.AKENEO_NATIVE_WEBHOOK_SECRET).update(stamp + '.' + raw).digest('hex');
    const item = {
      json: { headers: { 'x-akeneo-request-timestamp': stamp, 'x-akeneo-request-signature': signature } },
      binary: { data: { data: Buffer.from(raw + (tamper ? ' ' : '')).toString('base64') } }
    };
    return run(env, { first: () => item }, () => ({ createHmac, timingSafeEqual }));
  };
  const groups = await dispatch(splitEnv);
  assert.deepEqual(groups.map(g => g.json.store), splitEnv.MEDUSA_SPLIT_STORES.split(','));
  assert(!JSON.stringify(groups).includes('qa-'));
  for (const [i, host] of ['lit', 'fil', 'used'].entries()) {
    const { json, binary } = groups[i];
    assert.equal(binary, groups[0].binary);
    assert.equal(expression(http.parameters.url, json, splitEnv), 'https://' + host + '.invalid/admin/akeneo/webhook');
    assert.equal(expression(http.parameters.headerParameters.parameters[0].value, json, splitEnv), 'Bearer qa-' + host);
  }
  const partial = await dispatch({ ...splitEnv, MEDUSA_SPLIT_STORES: 'filosofica' });
  assert.deepEqual(partial.map(g => g.json.store), ['filosofica', 'shared']);
  assert.equal((await dispatch(splitEnv, 'a', true))[0].json.statusCode, 401);
  assert.equal((await dispatch({ ...splitEnv, SEGUNDAZO_MEDUSA_URL: 'https://lit.invalid' }))[0].json.statusCode, 503);
  const combine = new Function('$input', '$env', '$', '$runIndex', aggregate.parameters.jsCode);
  const result = (answers, sent = groups) => combine({ all: () => answers }, splitEnv, name => {
    assert.equal(name, verifier.name);
    return { all: () => sent };
  }, 0)[0].json;
  const ack = { json: { statusCode: 202, body: { accepted: 1, duplicates: 0 } } };
  const replay = { json: { statusCode: 202, body: { accepted: 0, duplicates: 1 } } };
  const ok = { json: { statusCode: 200, body: { ok: true } } };
  assert.equal(result([ack, ack]).statusCode, 502);
  assert.equal(result([ack, ack, ok]).statusCode, 502);
  const error = { json: { statusCode: 503 } };
  const pending = result([ack, error, ack]);
  assert.equal(pending.retry, true);
  assert.equal(pending.store, 'filosofica');
  assert.equal(pending.confirmed.length, 2);
  const second = reply => combine({ all: () => [reply] }, splitEnv, name => ({
    all: () => name === verifier.name ? groups : [{ json: pending }]
  }), 1)[0].json;
  assert.equal(second(error).statusCode, 503);
  assert.deepEqual(second(replay).body, { accepted: 2, duplicates: 1 });
  assert.equal(result([ack, { json: { error: 'timeout' } }, ack]).retry, true);
  assert.equal(result([ack, { json: { statusCode: 422 } }, ack]).statusCode, 422);
  assert.equal(result([ack, ack, { ...ack, pairedItem: { item: 0 } }]).statusCode, 502);
  const retry = result([replay, ack, replay]);
  assert.equal(retry.statusCode, 202);
  assert.deepEqual(retry.body, { accepted: 1, duplicates: 2 });
  assert.equal(retry.destinations[1].store, 'filosofica');
  assert.equal(result([ok, ok, ok], await dispatch(splitEnv, '')).statusCode, 200);
});

test('07 fija origen, método, credencial y paginación para lecturas del ERP', async () => {
  const { nodes, connections } = await load('07-erpnext-book-inventory.json');
  const [, validator, choose] = nodes;
  const validate = (body, env = splitEnv) => new Function('$json', '$env', validator.parameters.jsCode)({ body }, env)[0].json;
  const request = (bookstore_id, expected_origin) => ({
    bookstore_id, expected_origin, operation: 'orders', offset: 100, split_stores: splitEnv.MEDUSA_SPLIT_STORES,
    path: '/admin/users', url: 'https://other.invalid'
  });
  for (const [store, origin, credential] of [
    ['literaria', 'https://lit.invalid', 'ErpInventoryLiteraria07'],
    ['filosofica', 'https://fil.invalid', 'ErpInventoryFilosofica07'],
    ['segundazo-libros', 'https://used.invalid', 'SegundazoMedusaHeader'],
    ['shared', 'http://shared:9000', 'ErpInventoryShared07']
  ]) {
    const body = request(store, origin);
    const data = validate(body);
    const index = expression(choose.parameters.output, data);
    const relay = nodes.find(n => n.name === connections[choose.name].main[index][0].node);
    assert.equal(relay.credentials.httpHeaderAuth.id, credential);
    assert.equal(relay.parameters.method, 'GET');
    assert.equal(relay.parameters.options.redirect.redirect.followRedirects, false);
    assert.equal(expression(relay.parameters.url, data, splitEnv), origin + data.path);
    assert.match(data.path, /^\/admin\/orders\?limit=100&offset=100&fields=.*payment_sessions.id$/);
    const locations = validate({ ...body, operation: 'locations' });
    if (store !== 'shared') assert.equal(locations.path, '/admin/stock-locations');
    else assert.deepEqual(locations, {});
    for (const patch of [{ expected_origin: 'other' }, { operation: 'users' }, { offset: -1 }, { offset: '0' }, { split_stores: '' }]) {
      assert.deepEqual(validate({ ...body, ...patch }), {});
    }
  }
  assert.deepEqual(validate(request('shared', splitEnv.MEDUSA_BASE_URL), { ...splitEnv, MEDUSA_LEGACY_ORDERS_RETIRED: 'true' }), {});
  assert.deepEqual(validate(request('literaria', 'https://lit.invalid'), {}), {});
});

test('03 exige la ruta de usados y nunca acepta una URL aportada por el emisor', async () => {
  const { nodes: [, validator, http] } = await load('03-segundazo-inventory.json');
  const run = new Function('$json', '$env', validator.parameters.jsCode);
  const snapshot = { bookstore_id: 'segundazo-libros', book_condition: 'used', mode: 'stock', sku: 'segundazo-a' };
  const body = { snapshot, expected_origin: splitEnv.SEGUNDAZO_MEDUSA_URL, split_stores: splitEnv.MEDUSA_SPLIT_STORES };
  assert.equal(run({ body }, splitEnv)[0].json, snapshot);
  assert.throws(() => run({ body: { ...body, expected_origin: splitEnv.MEDUSA_BASE_URL } }, splitEnv));
  assert.equal(expression(http.parameters.url, {}, splitEnv), 'https://used.invalid/admin/erpnext/snapshot');
  assert.equal(expression(http.parameters.url, {}, { MEDUSA_BASE_URL: 'http://shared' }), 'http://shared/admin/erpnext/snapshot');
});
