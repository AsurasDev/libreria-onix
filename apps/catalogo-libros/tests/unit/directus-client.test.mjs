import assert from 'node:assert/strict';
import test from 'node:test';
import { DirectusClient, DirectusError } from '../../src/directus-client.mjs';

test('exists solo interpreta 403 como ausente cuando el llamador ya verificó acceso', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    errors: [{ message: 'You do not have permission.' }]
  }), {
    status: 403,
    headers: { 'Content-Type': 'application/json' }
  });

  try {
    const client = new DirectusClient({ url: 'https://directus.example.com', token: 'test' });

    assert.equal(
      await client.exists('/collections/missing', { forbiddenAsMissing: true }),
      null
    );
    await assert.rejects(
      client.exists('/collections/missing'),
      (error) => error instanceof DirectusError && error.status === 403
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('request reintenta respuestas transitorias de Directus', async () => {
  const originalFetch = globalThis.fetch;
  let attempts = 0;
  globalThis.fetch = async () => {
    attempts += 1;
    if (attempts < 3) {
      return new Response(JSON.stringify({
        errors: [{ message: 'Service "api" is unavailable. Under pressure.' }]
      }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    return new Response(JSON.stringify({ data: [{ id: 'ready' }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  };

  try {
    const client = new DirectusClient({
      url: 'https://directus.example.com',
      token: 'test',
      maxRetries: 3,
      retryBaseDelayMs: 1
    });

    assert.deepEqual(await client.request('/items/books'), { data: [{ id: 'ready' }] });
    assert.equal(attempts, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('uploadFile usa multipart y devuelve un UUID apto para /assets', async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url, options };
    return new Response(JSON.stringify({ data: { id: 'file-123', storage: 's3' } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  };

  try {
    const client = new DirectusClient({
      url: 'http://directus:8055/',
      publicUrl: 'https://directus.example.com/',
      token: 'test'
    });
    const file = await client.uploadFile({
      data: Buffer.from('imagen'),
      filename: 'portada.jpg',
      contentType: 'image/jpeg',
      folder: 'catalogo',
      title: 'Portada',
      metadata: {
        tags: ['LIBRERIA-ONIX', '9797553066508', 'cover'],
        description: 'Portada canónica'
      }
    });

    assert.deepEqual(file, { id: 'file-123', storage: 's3' });
    assert.equal(captured.url, 'http://directus:8055/files');
    assert.equal(captured.options.headers.Authorization, 'Bearer test');
    assert.equal(captured.options.headers['Content-Type'], undefined);
    assert.equal(captured.options.body instanceof FormData, true);
    assert.equal(captured.options.body.get('folder'), 'catalogo');
    assert.deepEqual(JSON.parse(captured.options.body.get('tags')), [
      'LIBRERIA-ONIX', '9797553066508', 'cover'
    ]);
    assert.equal(captured.options.body.get('description'), 'Portada canónica');
    assert.equal(client.assetUrl(file.id), 'https://directus.example.com/assets/file-123');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
