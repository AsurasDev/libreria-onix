import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const [sourceProject, sourceService, targetProject, targetService, allowlistInput] =
  process.argv.slice(2);

if (![sourceProject, sourceService, targetProject, targetService, allowlistInput].every(Boolean)) {
  throw new Error(
    'Uso: clone-railway-service-vars.mjs <proyecto-origen> <servicio-origen> '
      + '<proyecto-destino> <servicio-destino> <VAR1,VAR2,...>'
  );
}

const railwayEnv = {
  ...process.env,
  RAILWAY_CALLER: 'skill:use-railway@1.2.1',
  RAILWAY_AGENT_SESSION: process.env.RAILWAY_AGENT_SESSION
    ?? 'railway-skill-libreria-production-migration'
};

async function resolveProject(value) {
  if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(value)) return value;
  const { stdout } = await execFileAsync('railway', ['list', '--json'], {
    env: railwayEnv,
    maxBuffer: 16 * 1024 * 1024
  });
  const match = JSON.parse(stdout).find((candidate) => candidate.name === value);
  if (!match) throw new Error(`Railway no encontró el proyecto ${value}.`);
  return match.id;
}

const sourceProjectId = await resolveProject(sourceProject);
const targetProjectId = await resolveProject(targetProject);

const { stdout } = await execFileAsync('railway', [
  'variable', 'list',
  '--project', sourceProjectId,
  '--environment', 'production',
  '--service', sourceService,
  '--json'
], { env: railwayEnv, maxBuffer: 16 * 1024 * 1024 });

const sourceVariables = JSON.parse(stdout);
const mappings = allowlistInput.split(',').map((value) => value.trim()).filter(Boolean)
  .map((entry) => {
    const [sourceName, targetName = sourceName] = entry.split('=>');
    return { sourceName, targetName };
  });
const missing = mappings
  .filter(({ sourceName }) => sourceVariables[sourceName] === undefined)
  .map(({ sourceName }) => sourceName);
if (missing.length) throw new Error(`Variables ausentes en origen: ${missing.join(', ')}`);

const setFromStdin = (name, value) => new Promise((resolve, reject) => {
  const child = spawn('railway', [
    'variable', 'set', name,
    '--stdin',
    '--skip-deploys',
    '--project', targetProjectId,
    '--environment', 'production',
    '--service', targetService,
    '--json'
  ], { env: railwayEnv, stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  child.on('error', reject);
  child.on('close', (code) => {
    if (code === 0) resolve();
    else reject(new Error(`No se pudo copiar ${name}: ${stderr.trim()}`));
  });
  child.stdin.end(value);
});

for (const { sourceName, targetName } of mappings) {
  await setFromStdin(targetName, sourceVariables[sourceName]);
}
process.stdout.write(JSON.stringify({
  sourceService,
  targetService,
  copied: mappings.map(({ targetName }) => targetName)
}) + '\n');
