import assert from 'node:assert/strict';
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
  assert.doesNotMatch(dockerfile, /n8nio\/n8n:latest/);
  assert.equal(railway.deploy.healthcheckPath, '/healthz');
  assert.equal(railway.deploy.healthcheckTimeout, 120);
});
