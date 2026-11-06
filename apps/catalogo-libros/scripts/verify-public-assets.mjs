import { clientFromEnvironment } from '../src/directus-client.mjs';
import { catalogAssetTag } from '../src/public-assets-policy.mjs';

const client = clientFromEnvironment();
await client.login();

const params = new URLSearchParams({ limit: '1', fields: 'id,title,storage,tags' });
params.set('filter[tags][_contains]', catalogAssetTag);
const tagged = (await client.request(`/files?${params}`)).data[0];
if (!tagged) {
  throw new Error('No hay un directus_files etiquetado LIBRERIA-ONIX; ejecuta primero npm run bootstrap.');
}

let privateFile;
try {
  privateFile = await client.uploadFile({
    data: Buffer.from('comprobacion privada'),
    filename: 'comprobacion-privada.txt',
    contentType: 'text/plain',
    title: `PRIVATE-ASSET-CHECK:${Date.now()}`,
    metadata: { tags: ['PRIVATE-ASSET-CHECK'] }
  });

  const [publicResponse, catalogFileResponse] = await Promise.all([
    fetch(client.assetUrl(tagged.id), { redirect: 'manual' }),
    fetch(client.assetUrl(privateFile.id), { redirect: 'manual' })
  ]);

  if (!publicResponse.ok) {
    throw new Error(`El asset etiquetado respondió ${publicResponse.status}; se esperaba 2xx.`);
  }
  if (!catalogFileResponse.ok) {
    throw new Error(`Directus Core no sirvió el archivo de catálogo: ${catalogFileResponse.status}.`);
  }

  console.log(JSON.stringify({
    ok: true,
    tagged: { id: tagged.id, status: publicResponse.status },
    directusCoreReadScope: 'all-files-in-dedicated-catalog-instance',
    untagged: { id: privateFile.id, status: catalogFileResponse.status },
    minioPublicAccess: false
  }, null, 2));
} finally {
  if (privateFile?.id) {
    // La API de Directus también borra el objeto temporal del bucket privado.
    await client.request(`/files/${privateFile.id}`, { method: 'DELETE' });
  }
}
