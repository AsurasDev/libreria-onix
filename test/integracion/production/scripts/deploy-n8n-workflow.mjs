import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const required = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name}.`);
  return value;
};
const railwayEnv = {
  ...process.env,
  RAILWAY_CALLER: 'skill:use-railway@1.2.1',
  RAILWAY_AGENT_SESSION: required('RAILWAY_AGENT_SESSION')
};
const workflowName = process.env.N8N_WORKFLOW_NAME
  ?? required('N8N_DIRECTUS_TO_AKENEO_WORKFLOW_NAME');
required('N8N_AKENEO_TO_MEDUSA_WORKFLOW_NAME');
const workflowPath = new URL(
  '../../../../apps/integraciones/n8n/workflows/01-onix-a-akeneo.json',
  import.meta.url
);
const workflow = JSON.parse(await readFile(workflowPath, 'utf8'));
if (workflow.name !== workflowName) {
  throw new Error(`El workflow versionado no coincide con ${workflowName}.`);
}

async function resolveProject(project) {
  if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(project)) return project;
  const { stdout } = await execFileAsync('railway', ['list', '--json'], {
    env: railwayEnv,
    maxBuffer: 8 * 1024 * 1024
  });
  const match = JSON.parse(stdout).find((candidate) => candidate.name === project);
  if (!match) throw new Error(`Railway no encontró el proyecto ${project}.`);
  return match.id;
}

const projectId = await resolveProject(required('RAILWAY_PROJECT'));
const n8nRoot = fileURLToPath(new URL('../../../../apps/integraciones/n8n/', import.meta.url));
const { stdout, stderr } = await execFileAsync('railway', [
  'up', n8nRoot,
  '--path-as-root',
  '--project', projectId,
  '--environment', process.env.RAILWAY_ENVIRONMENT ?? 'production',
  '--service', required('RAILWAY_N8N_SERVICE'),
  '--ci', '--detach',
  '--message', 'Install versioned Directus-to-Akeneo workflow at safe start'
], {
  env: railwayEnv,
  maxBuffer: 16 * 1024 * 1024
});

process.stdout.write(stdout);
process.stderr.write(stderr);
