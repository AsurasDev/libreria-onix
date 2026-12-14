import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';

const allowedName = process.env.N8N_ALLOWED_WORKFLOW_NAME;
if (!allowedName) {
  throw new Error('N8N_SAFE_START requiere N8N_ALLOWED_WORKFLOW_NAME.');
}

const exportedPath = '/tmp/libreria-onix-safe-start-workflows.json';
const desiredPath = process.env.N8N_ALLOWED_WORKFLOW_PATH
  ?? '/opt/libreria-onix/01-onix-a-akeneo.json';
const importPath = '/tmp/libreria-onix-safe-start-import.json';
const run = (args, includeOutput = true) => {
  const result = spawnSync('n8n', args, { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`n8n ${args.join(' ')}: ${includeOutput ? (result.stderr || result.stdout) : 'falló el comando'}`);
  }
  return result.stdout;
};

run(['export:workflow', '--all', `--output=${exportedPath}`]);
const workflows = JSON.parse(readFileSync(exportedPath, 'utf8'));
const segundazoEnabled = process.env.SEGUNDAZO_WORKFLOW_ENABLED === 'true';
const segundazoName = '03 · Segundazo · inventario ERPNext a Medusa';
const themaEnabled = process.env.THEMA_WORKFLOW_ENABLED === 'true';
const themaName = '04 · Clasificación Thema con IA';
const intakeEnabled = process.env.CELESA_INTAKE_ENABLED === 'true';
const intakeName = '05 · Recepción automática CSV Celesa';
const akeneoMedusaEnabled = process.env.AKENEO_MEDUSA_WORKFLOW_ENABLED === 'true';
const akeneoMedusaName = '06 · Eventos de Akeneo a Medusa';
const akeneoMedusaId = 'LibreriaAkeneoMedusaEvents';
const erpInventoryEnabled = process.env.ERP_INVENTORY_WORKFLOW_ENABLED === 'true';
const erpInventoryName = '07 · Precios e inventario ERPNext a Medusa';
const erpInventoryId = 'LibreriaErpInventory07';
const erpInventoryMissingConfiguration = erpInventoryEnabled ? [
  'N8N_ERP_INVENTORY_WEBHOOK_TOKEN', 'ERP_INVENTORY_MEDUSA_LITERARIA_URL', 'ERP_INVENTORY_MEDUSA_FILOSOFICA_URL',
  'ERP_INVENTORY_MEDUSA_LITERARIA_API_KEY', 'ERP_INVENTORY_MEDUSA_FILOSOFICA_API_KEY',
].filter(key => !process.env[key]?.trim()) : [];
if (akeneoMedusaEnabled && !process.env.MEDUSA_BASE_URL) {
  throw new Error('Eventos de Akeneo a Medusa requiere MEDUSA_BASE_URL.');
}
const akeneoMedusa = akeneoMedusaEnabled
  ? JSON.parse(readFileSync('/opt/libreria-onix/06-akeneo-medusa-events.json', 'utf8'))
  : null;
if (akeneoMedusaEnabled) {
  if (akeneoMedusa?.id !== akeneoMedusaId || akeneoMedusa.name !== akeneoMedusaName) {
    throw new Error('El workflow versionado no coincide con el ID y nombre del flujo 06.');
  }
  const existing = workflows.find(({ id }) => id === akeneoMedusaId);
  if (existing && existing.name !== akeneoMedusaName) {
    throw new Error('El ID del flujo 06 pertenece a otro workflow.');
  }
}
let erpInventory;
if (erpInventoryEnabled && erpInventoryMissingConfiguration.length === 0) {
  erpInventory = JSON.parse(readFileSync('/opt/libreria-onix/07-erpnext-book-inventory.json', 'utf8'));
  if (erpInventory?.id !== erpInventoryId || erpInventory.name !== erpInventoryName) {
    throw new Error('El workflow versionado no coincide con el ID y nombre del flujo 07.');
  }
  const existing = workflows.find(({ id }) => id === erpInventoryId);
  if (existing && existing.name !== erpInventoryName) {
    throw new Error('El ID del flujo 07 pertenece a otro workflow.');
  }
}
const retired = workflows.filter((workflow) => {
  if (workflow.id === akeneoMedusaId || workflow.name === akeneoMedusaName) {
    return !akeneoMedusaEnabled || workflow.id !== akeneoMedusaId;
  }
  if (workflow.id === erpInventoryId || workflow.name === erpInventoryName) {
    return !erpInventory || workflow.id !== erpInventoryId;
  }
  return workflow.name !== allowedName
    && !(segundazoEnabled && workflow.name === segundazoName)
    && !(themaEnabled && workflow.name === themaName)
    && !(intakeEnabled && workflow.name === intakeName);
});
const matches = workflows.filter((workflow) => workflow.name === allowedName);

for (const workflow of retired) {
  run(['update:workflow', `--id=${workflow.id}`, '--active=false']);
}
for (const duplicate of matches.slice(1)) {
  run(['update:workflow', `--id=${duplicate.id}`, '--active=false']);
}

const desired = JSON.parse(readFileSync(desiredPath, 'utf8'));
if (desired.name !== allowedName) {
  throw new Error(`El workflow versionado no coincide con ${allowedName}.`);
}
const targetId = matches[0]?.id || 'LibreriaOnixDirectusAkeneo';
desired.id = targetId;
desired.active = true;
delete desired.versionId;
delete desired.activeVersionId;
delete desired.versionCounter;
writeFileSync(importPath, JSON.stringify(desired));
// En modo regular n8n 2.x no admite --activeState=fromJson. Se importa el
// contenido y se activa de forma explícita con el comando estable siguiente.
run(['import:workflow', `--input=${importPath}`]);
run(['update:workflow', `--id=${targetId}`, '--active=true']);
run(['export:workflow', `--id=${targetId}`, `--output=${exportedPath}`]);
const verified = JSON.parse(readFileSync(exportedPath, 'utf8'))[0];
if (!verified || verified.name !== allowedName || verified.nodes.length !== desired.nodes.length) {
  throw new Error('La verificación del workflow importado no coincide con el artefacto versionado.');
}

if (segundazoEnabled) {
  for (const key of ['SEGUNDAZO_WEBHOOK_TOKEN', 'SEGUNDAZO_MEDUSA_API_KEY', 'MEDUSA_BASE_URL']) {
    if (!process.env[key]) throw new Error(`Segundazo requiere ${key}.`);
  }
  const credentialPath = '/tmp/segundazo-credentials.json';
  writeFileSync(credentialPath, JSON.stringify([
    { id: 'SegundazoErpHeader', name: 'ERPNext Segundazo webhook', type: 'httpHeaderAuth',
      data: { name: 'Authorization', value: `Bearer ${process.env.SEGUNDAZO_WEBHOOK_TOKEN}` } },
    { id: 'SegundazoMedusaHeader', name: 'Medusa Admin Segundazo', type: 'httpHeaderAuth',
      data: { name: 'Authorization', value: `Basic ${Buffer.from(`${process.env.SEGUNDAZO_MEDUSA_API_KEY}:`).toString('base64')}` } },
  ]), { mode: 0o600 });
  try { run(['import:credentials', `--input=${credentialPath}`]); }
  finally { unlinkSync(credentialPath); }
  const secondhand = JSON.parse(readFileSync('/opt/libreria-onix/03-segundazo-inventory.json', 'utf8'));
  const existing = workflows.filter(w => w.name === segundazoName);
  for (const duplicate of existing.slice(1)) run(['update:workflow', `--id=${duplicate.id}`, '--active=false']);
  secondhand.id = existing[0]?.id || 'LibreriaSegundazoInventory';
  secondhand.nodes.find(n => n.id === 'segundazo-in').credentials.httpHeaderAuth.id = 'SegundazoErpHeader';
  secondhand.nodes.find(n => n.id === 'segundazo-out').credentials.httpHeaderAuth.id = 'SegundazoMedusaHeader';
  const secondhandPath = '/tmp/segundazo-workflow.json';
  writeFileSync(secondhandPath, JSON.stringify(secondhand));
  run(['import:workflow', `--input=${secondhandPath}`]);
  run(['update:workflow', `--id=${secondhand.id}`, '--active=true']);
}

// La clasificación Thema llama a Claude. Solo se activa a propósito y con su
// propia clave; la credencial se importa desde el entorno y no se versiona.
if (themaEnabled) {
  for (const key of ['ANTHROPIC_API_KEY', 'ONIX_SYNC_URL', 'ONIX_SYNC_SECRET']) {
    if (!process.env[key]) throw new Error(`La clasificación Thema requiere ${key}.`);
  }
  const credentialPath = '/tmp/thema-credentials.json';
  writeFileSync(credentialPath, JSON.stringify([
    { id: 'LibreriaAnthropic', name: 'Anthropic Librería', type: 'anthropicApi',
      data: { apiKey: process.env.ANTHROPIC_API_KEY } },
  ]), { mode: 0o600 });
  try { run(['import:credentials', `--input=${credentialPath}`]); }
  finally { unlinkSync(credentialPath); }
  const thema = JSON.parse(readFileSync('/opt/libreria-onix/04-thema-clasificacion.json', 'utf8'));
  if (thema.name !== themaName) throw new Error(`El workflow versionado no coincide con ${themaName}.`);
  const existing = workflows.filter(w => w.name === themaName);
  for (const duplicate of existing.slice(1)) run(['update:workflow', `--id=${duplicate.id}`, '--active=false']);
  thema.id = existing[0]?.id || 'LibreriaThemaClasificacion';
  for (const node of thema.nodes) {
    if (node.credentials?.anthropicApi) node.credentials.anthropicApi.id = 'LibreriaAnthropic';
  }
  const themaPath = '/tmp/thema-workflow.json';
  writeFileSync(themaPath, JSON.stringify(thema));
  run(['import:workflow', `--input=${themaPath}`]);
  run(['update:workflow', `--id=${thema.id}`, '--active=true']);
}

if (intakeEnabled) {
  for (const key of ['ERP_BASE_URL', 'CELESA_INTAKE_WEBHOOK_TOKEN', 'CELESA_ERP_AUTHORIZATION', 'ONIX_SYNC_URL', 'ONIX_SYNC_SECRET']) {
    if (!process.env[key]) throw new Error(`Celesa requiere ${key}.`);
  }
  const credentialPath = '/tmp/celesa-intake-credentials.json';
  writeFileSync(credentialPath, JSON.stringify([
    {id:'CelesaIntakeHeader',name:'Celesa intake webhook',type:'httpHeaderAuth',data:{name:'Authorization',value:`Bearer ${process.env.CELESA_INTAKE_WEBHOOK_TOKEN}`}},
    {id:'CelesaErpHeader',name:'Celesa ERP service',type:'httpHeaderAuth',data:{name:'Authorization',value:process.env.CELESA_ERP_AUTHORIZATION}},
    {id:'CelesaSyncHeader',name:'Celesa catalog status',type:'httpHeaderAuth',data:{name:'Authorization',value:`Bearer ${process.env.ONIX_SYNC_SECRET}`}},
  ]), {mode:0o600});
  try { run(['import:credentials', `--input=${credentialPath}`]); }
  finally { unlinkSync(credentialPath); }
  const desiredIntake = JSON.parse(readFileSync('/opt/libreria-onix/05-celesa-intake.json','utf8'));
  const existing = workflows.filter(w => w.name === intakeName);
  for (const duplicate of existing.slice(1)) run(['update:workflow', `--id=${duplicate.id}`, '--active=false']);
  desiredIntake.id = existing[0]?.id || 'CelesaIntake05';
  desiredIntake.active = true;
  writeFileSync(importPath, JSON.stringify(desiredIntake));
  run(['import:workflow', `--input=${importPath}`]);
  run(['update:workflow', `--id=${desiredIntake.id}`, '--active=true']);
}

if (akeneoMedusa) {
  akeneoMedusa.active = false;
  delete akeneoMedusa.versionId;
  delete akeneoMedusa.activeVersionId;
  delete akeneoMedusa.versionCounter;
  const workflowPath = '/tmp/akeneo-medusa-events-workflow.json';
  writeFileSync(workflowPath, JSON.stringify(akeneoMedusa));
  try { run(['import:workflow', `--input=${workflowPath}`]); }
  finally { unlinkSync(workflowPath); }
  run(['update:workflow', `--id=${akeneoMedusaId}`, '--active=true']);
}

if (erpInventory) {
  const credentialsPath = '/tmp/erp-inventory-credentials.json';
  const workflowPath = '/tmp/erp-inventory-workflow.json';
  const basic = key => `Basic ${Buffer.from(`${process.env[key]}:`).toString('base64')}`;
  const headers = [
    ['ErpInventoryIngress07', 'ERPNext · Inventario webhook', `Bearer ${process.env.N8N_ERP_INVENTORY_WEBHOOK_TOKEN}`],
    ['ErpInventoryLiteraria07', 'ERPNext · Medusa Literaria', basic('ERP_INVENTORY_MEDUSA_LITERARIA_API_KEY')],
    ['ErpInventoryFilosofica07', 'ERPNext · Medusa Filosófica', basic('ERP_INVENTORY_MEDUSA_FILOSOFICA_API_KEY')],
  ];
  writeFileSync(credentialsPath, JSON.stringify(headers.map(([id, name, value]) => ({
    id, name, type: 'httpHeaderAuth', data: { name: 'Authorization', value },
  }))), { mode: 0o600 });
  try { run(['import:credentials', `--input=${credentialsPath}`], false); }
  finally { unlinkSync(credentialsPath); }

  erpInventory.active = false;
  delete erpInventory.versionId;
  delete erpInventory.activeVersionId;
  delete erpInventory.versionCounter;
  writeFileSync(workflowPath, JSON.stringify(erpInventory));
  try { run(['import:workflow', `--input=${workflowPath}`]); }
  finally { unlinkSync(workflowPath); }
  run(['update:workflow', `--id=${erpInventoryId}`, '--active=true']);
}

process.stdout.write(JSON.stringify({
  safeStart: true,
  allowedWorkflow: allowedName,
  workflowId: targetId,
  nodes: verified.nodes.length,
  retiredDisabled: retired.length,
  duplicatesDisabled: Math.max(0, matches.length - 1),
  akeneoMedusaWorkflowId: akeneoMedusa?.id ?? null,
  erpInventoryWorkflowId: erpInventory?.id ?? null,
  erpInventoryMissingConfiguration,
}) + '\n');
