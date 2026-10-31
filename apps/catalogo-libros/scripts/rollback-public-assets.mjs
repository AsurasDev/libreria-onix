import { clientFromEnvironment } from '../src/directus-client.mjs';
import { rollbackCatalogAssetPolicy } from '../src/public-assets-policy.mjs';

const client = clientFromEnvironment();
await client.login();
const result = await rollbackCatalogAssetPolicy(client);
console.log(JSON.stringify({ ok: true, ...result }, null, 2));
