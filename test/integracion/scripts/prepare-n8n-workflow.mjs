import { mkdir, readFile, writeFile } from 'node:fs/promises';
const workflow01Id = process.env.TEST_WORKFLOW_01_ID ?? 'LibreriaOnixE2E01';
const source = JSON.parse(await readFile('/app/integraciones/n8n/workflows/01-onix-a-akeneo.json', 'utf8'));
const retired = JSON.parse(await readFile('/app/integraciones/n8n/workflows/02-akeneo-a-medusa.json', 'utf8'));

if (retired.active || retired.nodes.some((node) => node.name === 'Entregar a Medusa')) {
  throw new Error('El flujo 02 debe permanecer retirado antes de ejecutar la integración local.');
}

const trigger = source.nodes.find((node) => node.name === 'Webhook Directus');
if (!trigger || trigger.type !== 'n8n-nodes-base.webhook') {
  throw new Error('El flujo 01 local debe conservar el webhook productivo de Directus.');
}
if (source.nodes.some((node) => node.type === 'n8n-nodes-base.scheduleTrigger')) {
  throw new Error('El flujo 01 no puede contener un disparador periódico.');
}

source.id = workflow01Id;
source.name = 'E2E local · ONIX (Directus) → Akeneo';
source.active = false;
delete source.versionId;
delete source.meta;

await mkdir('/runtime', { recursive: true });
await writeFile('/runtime/workflow-01-e2e.json', `${JSON.stringify(source, null, 2)}\n`);
await writeFile('/runtime/workflow-policy.json', `${JSON.stringify({
  sourceWorkflow: '01-onix-a-akeneo.json',
  workflowId: workflow01Id,
  trigger: 'webhook',
  webhookPath: trigger.parameters.path,
  scheduled: false,
  imported: [workflow01Id],
  retiredWorkflow: '02-akeneo-a-medusa.json',
  medusaAuthority: 'native-admin-inventory-api',
  medusaWorkflowImported: false
}, null, 2)}\n`);

console.log(JSON.stringify({ workflow01Id, medusaWorkflowImported: false }));
