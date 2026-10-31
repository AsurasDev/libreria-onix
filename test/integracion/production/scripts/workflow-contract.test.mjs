import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const workflowPath = new URL(
  '../../../../apps/integraciones/n8n/workflows/02-akeneo-a-medusa.json',
  import.meta.url
);
const activeWorkflowPath = new URL(
  '../../../../apps/integraciones/n8n/workflows/01-onix-a-akeneo.json',
  import.meta.url
);

test('el flujo 01 productivo solo tiene webhook y no programación periódica', async () => {
  const workflow = JSON.parse(await readFile(activeWorkflowPath, 'utf8'));
  assert.equal(workflow.nodes.some((node) => node.type === 'n8n-nodes-base.webhook'), true);
  assert.equal(workflow.nodes.some((node) => node.type === 'n8n-nodes-base.scheduleTrigger'), false);
});

test('el flujo 02 está retirado y no puede escribir catálogo o inventario Medusa', async () => {
  const workflow = JSON.parse(await readFile(workflowPath, 'utf8'));
  assert.equal(workflow.active, false);
  assert.ok(workflow.nodes.some((node) => node.name === 'Informar retiro'));
  assert.equal(workflow.nodes.some((node) => node.name === 'Entregar a Medusa'), false);
  assert.equal(
    workflow.nodes.some((node) => /httpRequest/i.test(node.type)),
    false,
    'un workflow retirado no debe conservar nodos HTTP capaces de mutar Medusa'
  );
});

test('el despliegue instala el flujo 01 antes del arranque con la CLI estable de n8n', async () => {
  const deployer = await readFile(new URL('./deploy-n8n-workflow.mjs', import.meta.url), 'utf8');
  const safeStart = await readFile(
    new URL('../../../../apps/integraciones/n8n/safe-start.mjs', import.meta.url),
    'utf8'
  );
  assert.match(deployer, /railway.+up/s);
  assert.match(safeStart, /export:workflow/);
  assert.match(safeStart, /import:workflow/);
  assert.match(safeStart, /update:workflow/);
  assert.doesNotMatch(`${deployer}\n${safeStart}`, /sqlite3@|workflow_entity|workflow_history/);
});

test('producción provisiona el Event Hook sin extraer ni modificar credenciales administrativas', async () => {
  const provisioner = await readFile(
    new URL('./provision-directus-n8n-webhook.mjs', import.meta.url),
    'utf8'
  );
  assert.match(provisioner, /FlowsService/);
  assert.match(provisioner, /OperationsService/);
  assert.match(provisioner, /accountability: null/);
  assert.match(provisioner, /railway.+ssh/s);
  assert.match(provisioner, /\/flows/);
  assert.match(provisioner, /\/operations/);
  assert.doesNotMatch(provisioner, /ADMIN_EMAIL|ADMIN_PASSWORD|randomBytes|users passwd/);
  assert.doesNotMatch(provisioner, /INSERT\s+INTO|UPDATE\s+directus_users/i);
});
