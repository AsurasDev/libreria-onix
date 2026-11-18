import { execFileSync, spawnSync } from 'node:child_process';
import { readFile, writeFile, mkdir, mkdtemp, rm, chmod } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { root } from './runtime.mjs';

function docker(...args) {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

export async function withOnixWorkflow(syncUrl, callback) {
  const scratch = resolve(root, '.local-quality/pact-n8n');
  await mkdir(scratch, { recursive: true });
  const folder = await mkdtemp(resolve(scratch, 'run-'));
  await chmod(folder, 0o755);
  const name = 'booksstores-pact-' + randomUUID();
  let started = false;
  let failed = false;
  try {
    const dockerfile = await readFile(resolve(root, 'apps/integraciones/n8n/Dockerfile'), 'utf8');
    const image = dockerfile.match(/^FROM\s+(\S+)$/m)?.[1];
    if (!image || !image.includes('@sha256:')) throw new Error('Expected the pinned n8n application image');
    const workflow = JSON.parse(await readFile(
      resolve(root, 'apps/integraciones/n8n/workflows/01-onix-a-akeneo.json'), 'utf8'));
    // Metadata only: nodes, expressions and connections come from the deployed source.
    workflow.id = 'PactOnixWorkflow';
    delete workflow.versionId;
    workflow.active = false;
    await writeFile(resolve(folder, 'workflow.json'), JSON.stringify(workflow));
    const mock = new URL(syncUrl);
    mock.hostname = 'host.docker.internal';
    started = true;
    docker('run', '--detach', '--name', name,
      '--add-host', 'host.docker.internal:host-gateway',
      '--publish', '127.0.0.1::5678',
      '--volume', folder + ':/pact:ro',
      '--env', 'ONIX_SYNC_URL=' + mock.origin,
      '--env', 'ONIX_SYNC_SECRET=quality-pact-sync',
      '--env', 'DIRECTUS_WEBHOOK_SECRET=quality-pact-webhook',
      '--env', 'N8N_BLOCK_ENV_ACCESS_IN_NODE=false',
      '--env', 'N8N_DIAGNOSTICS_ENABLED=false',
      '--env', 'N8N_ENCRYPTION_KEY=quality-pact-ephemeral-encryption-only',
      '--env', 'N8N_SECURE_COOKIE=false',
      '--entrypoint', '/bin/sh', image, '-c',
      'n8n import:workflow --input=/pact/workflow.json && n8n publish:workflow --id=PactOnixWorkflow && exec n8n start');
    const address = docker('port', name, '5678/tcp').split('\n')[0];
    const baseUrl = 'http://' + address;
    const deadline = Date.now() + 120000;
    let ready = false;
    while (Date.now() < deadline) {
      try {
        if ((await fetch(baseUrl + '/healthz/readiness', {
          signal: AbortSignal.timeout(1500),
        })).ok) {
          ready = true;
          break;
        }
      } catch {}
      await new Promise((resume) => setTimeout(resume, 1000));
    }
    if (!ready) throw new Error('Real n8n workflow did not become ready');
    await callback(baseUrl + '/webhook/onix-directus-akeneo-v1');
  } catch (error) {
    failed = true;
    if (started) {
      const logs = spawnSync('docker', ['logs', '--tail', '150', name], { encoding: 'utf8' });
      const reports = resolve(root, '.local-quality/reports');
      await mkdir(reports, { recursive: true });
      await writeFile(resolve(reports, name + '.log'), (logs.stdout ?? '') + (logs.stderr ?? ''));
    }
    throw error;
  } finally {
    try {
      if (started) {
        const cleanup = spawnSync('docker', ['rm', '--force', name], { encoding: 'utf8' });
        if (cleanup.status !== 0 && !failed) {
          throw new Error('Could not remove the Pact n8n container: ' + cleanup.stderr);
        }
      }
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
