import { writeFile } from 'node:fs/promises';
import { frontendCatalogContract } from '../fixtures/catalog.mjs';

const output = new URL('../fixtures/frontend-catalog-contract.json', import.meta.url);
await writeFile(output, `${JSON.stringify(frontendCatalogContract(), null, 2)}\n`, 'utf8');
console.log(output.pathname);
