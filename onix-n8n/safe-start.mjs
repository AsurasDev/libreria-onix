import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const allowedName = process.env.N8N_ALLOWED_WORKFLOW_NAME;
if (!allowedName) {
  throw new Error('N8N_SAFE_START requiere N8N_ALLOWED_WORKFLOW_NAME.');
}

const exportedPath = '/tmp/libreria-onix-safe-start-workflows.json';
const desiredPath = process.env.N8N_ALLOWED_WORKFLOW_PATH
  ?? '/opt/libreria-onix/01-onix-a-akeneo.json';
const importPath = '/tmp/libreria-onix-safe-start-import.json';
const run = (args) => {
  const result = spawnSync('n8n', args, { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`n8n ${args.join(' ')}: ${result.stderr || result.stdout}`);
  }
  return result.stdout;
};

run(['export:workflow', '--all', `--output=${exportedPath}`]);
const workflows = JSON.parse(readFileSync(exportedPath, 'utf8'));
const retired = workflows.filter((workflow) => workflow.name !== allowedName);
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

process.stdout.write(JSON.stringify({
  safeStart: true,
  allowedWorkflow: allowedName,
  workflowId: targetId,
  nodes: verified.nodes.length,
  retiredDisabled: retired.length,
  duplicatesDisabled: Math.max(0, matches.length - 1)
}) + '\n');
