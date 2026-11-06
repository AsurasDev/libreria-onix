import { akeneoClientFromEnvironment } from '../../../apps/catalogo-libros/src/akeneo-client.mjs';
import { fixedIsbns } from '../fixtures/catalog.mjs';

const client = akeneoClientFromEnvironment();
const timeoutMs = Number(process.env.AKENEO_WAIT_TIMEOUT_MS ?? 180_000);
const started = Date.now();

while (Date.now() - started < timeoutMs) {
  const found = [];
  for (const isbn13 of fixedIsbns) {
    try {
      const response = await client.request(`/products/${isbn13}`);
      if (response?.identifier === isbn13) found.push(isbn13);
    } catch (error) {
      if (!/→ 404:/.test(error?.message ?? '')) throw error;
    }
  }
  if (found.length === fixedIsbns.length) {
    console.log(JSON.stringify({ ok: true, products: found }));
    process.exit(0);
  }
  await new Promise((resolve) => setTimeout(resolve, 2_000));
}

throw new Error(`Akeneo no recibió los cinco ISBN por webhook en ${timeoutMs} ms.`);
