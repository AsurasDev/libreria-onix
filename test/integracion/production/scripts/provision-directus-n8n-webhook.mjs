import { spawn } from 'node:child_process';
import {
  n8nWebhookFlow,
  n8nWebhookFlowId,
  n8nWebhookOperation,
  n8nWebhookOperationId
} from '../../../../apps/catalogo-libros/src/n8n-webhook-flow.mjs';
import { railway, railwayCommand, requireEnvironment } from '../lib/runtime.mjs';

requireEnvironment([
  'DIRECTUS_URL',
  'DIRECTUS_EMAIL',
  'DIRECTUS_PASSWORD',
  'RAILWAY_PROJECT',
  'RAILWAY_DIRECTUS_SERVICE',
  'RAILWAY_ENVIRONMENT',
  'RAILWAY_AGENT_SESSION'
]);

const base = process.env.DIRECTUS_URL.replace(/\/$/, '');
const provision = async (apiBase, token) => {
  const request = async (path, options = {}) => {
    const response = await fetch(`${apiBase}${path}`, {
      method: options.method || 'GET',
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/json',
        ...(options.body ? { 'content-type': 'application/json' } : {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    if (options.allowMissing && response.status === 404) return null;
    const text = await response.text();
    const body = text ? JSON.parse(text) : null;
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status} ${text.slice(0, 500)}`);
    return body;
  };

  const upsert = async (endpoint, definition) => {
    const current = await request(`${endpoint}/${definition.id}`, { allowMissing: true });
    if (!current) {
      await request(endpoint, { method: 'POST', body: definition });
      return 'created';
    }
    await request(`${endpoint}/${definition.id}`, { method: 'PATCH', body: definition });
    return 'updated';
  };

  const flowResult = await upsert('/flows', { ...n8nWebhookFlow, operation: null });
  const operationResult = await upsert('/operations', n8nWebhookOperation);
  await request(`/flows/${n8nWebhookFlow.id}`, {
    method: 'PATCH',
    body: { ...n8nWebhookFlow, operation: n8nWebhookOperation.id }
  });
  return {
    ok: true,
    flow: flowResult,
    operation: operationResult,
    flowId: n8nWebhookFlow.id,
    operationId: n8nWebhookOperation.id
  };
};

const provisionInsideDirectus = async () => {
  const project = await railwayCommand(['list', '--json']).then(({ stdout }) => {
    const match = JSON.parse(stdout).find((candidate) => candidate.name === railway.project);
    if (!match) throw new Error(`Railway no encontró el proyecto ${railway.project}.`);
    return match.id;
  });

  const remoteScript = `
    const flow = ${JSON.stringify(n8nWebhookFlow)};
    const operation = ${JSON.stringify(n8nWebhookOperation)};
    const apiUrl = import.meta.resolve('@directus/api');
    const databaseUrl = new URL('./database/index.js', apiUrl);
    const schemaUrl = new URL('./utils/get-schema.js', apiUrl);
    const flowsUrl = new URL('./services/flows.js', apiUrl);
    const operationsUrl = new URL('./services/operations.js', apiUrl);
    const { getDatabase } = await import(databaseUrl);
    const { getSchema } = await import(schemaUrl);
    const { FlowsService } = await import(flowsUrl);
    const { OperationsService } = await import(operationsUrl);
    const db = getDatabase();
    try {
      const schema = await getSchema({ database: db, bypassCache: true });
      const serviceOptions = { knex: db, schema, accountability: null };
      const flows = new FlowsService(serviceOptions);
      const operations = new OperationsService(serviceOptions);
      const upsert = async (table, service, definition) => {
        const current = await db(table).where({ id: definition.id }).first('id');
        if (!current) {
          await service.createOne(definition);
          return 'created';
        }
        await service.updateOne(definition.id, definition);
        return 'updated';
      };
      const flowResult = await upsert(
        'directus_flows',
        flows,
        { ...flow, operation: null }
      );
      const operationResult = await upsert(
        'directus_operations',
        operations,
        operation
      );
      await flows.updateOne(flow.id, { ...flow, operation: operation.id });
      console.log(JSON.stringify({
        ok: true,
        flow: flowResult,
        operation: operationResult,
        flowId: flow.id,
        operationId: operation.id,
        authentication: 'directus-internal-service'
      }));
    } finally {
      await db.destroy();
    }
    process.exit(0);
  `;

  const result = await new Promise((resolve, reject) => {
    const child = spawn('railway', [
      'ssh',
      '-p', project,
      '-e', railway.environment,
      '-s', process.env.RAILWAY_DIRECTUS_SERVICE,
      'node', '--input-type=module', '-'
    ], {
      env: {
        ...process.env,
        RAILWAY_CALLER: 'skill:use-railway@1.2.1',
        RAILWAY_AGENT_SESSION: process.env.RAILWAY_AGENT_SESSION
      },
      stdio: ['pipe', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`Provisionar Flow Directus falló (${code}): ${stderr || stdout}`));
    });
    child.stdin.end(remoteScript);
  });

  const summary = result.stdout.trim().split('\n').filter(Boolean).at(-1);
  return summary ? JSON.parse(summary) : null;
};

const login = await fetch(`${base}/auth/login`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    email: process.env.DIRECTUS_EMAIL,
    password: process.env.DIRECTUS_PASSWORD,
    mode: 'json'
  })
});

let parsed;
if (login.ok) {
  const token = (await login.json()).data.access_token;
  parsed = await provision(base, token);
} else if (login.status === 401) {
  parsed = await provisionInsideDirectus();
} else {
  throw new Error(`Login administrativo Directus: HTTP ${login.status}`);
}

if (
  !parsed?.ok
  || parsed.flowId !== n8nWebhookFlowId
  || parsed.operationId !== n8nWebhookOperationId
) {
  throw new Error('Directus no confirmó el Flow esperado.');
}
process.stdout.write(`${JSON.stringify(parsed)}\n`);
