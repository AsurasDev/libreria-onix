import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createSyncServer } from '../../server.mjs';

test('las rutas Thema del servidor real exigen el bearer y devuelven JSON del árbol', async () => {
  let directusCalls = 0;
  const server = createSyncServer({
    sync: async () => ({}),
    secret: 'local-unit-secret',
    directus: async () => { directusCalls++; throw new Error('Directus no disponible'); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`;
  const auth = { authorization: 'Bearer local-unit-secret' };
  const errors = console.error;
  console.error = () => {};
  try {
    assert.equal((await fetch(url + '/thema/children?scheme=93')).status, 401);
    const children = await fetch(url + '/thema/children?parent=F', { headers: auth });
    assert.equal(children.status, 200);
    assert.ok((await children.json()).items.some((item) => item.code === 'FV'));
    const validated = await fetch(url + '/thema/validate', {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ classification: { main: { code: 'FV', confidence: 0.8, rationale: 'Novela histórica.' } } })
    });
    assert.deepEqual((await validated.json()).ok, true);
    const pending = await fetch(url + '/thema/pending', { headers: auth });
    assert.equal(pending.status, 502);
    assert.match((await pending.json()).error, /Directus no disponible/);
    assert.equal(directusCalls, 1);
  } finally {
    console.error = errors;
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('la verificación Celesa exige secreto, POST y casos válidos', async () => {
  for (const secret of ['', 'local-unit-secret']) {
    const server=createSyncServer({secret});
    server.listen(0,'127.0.0.1');await once(server,'listening');
    const url=`http://127.0.0.1:${server.address().port}/celesa/verify`;
    try {
      assert.equal((await fetch(url)).status,401);
      const headers={authorization:'Bearer local-unit-secret','content-type':'application/json'};
      if (!secret) {
        assert.equal((await fetch(url,{method:'POST',headers,body:'{"cases":[]}'})).status,401);
      } else {
        assert.equal((await fetch(url,{headers})).status,405);
        assert.equal((await fetch(url,{method:'POST',headers,body:'{"cases":[{}]}'})).status,400);
        const valid=await fetch(url,{method:'POST',headers,body:'{"cases":[]}'});
        assert.equal(valid.status,200);assert.deepEqual(await valid.json(),{reports:[]});
      }
    } finally {await new Promise(resolve=>server.close(resolve));}
  }
});
