import { clientFromEnvironment } from '../src/directus-client.mjs';
import { provisionN8nWebhookFlow } from '../src/n8n-webhook-flow.mjs';

const client = clientFromEnvironment();
await client.login();

const result = await provisionN8nWebhookFlow(client);
console.log(JSON.stringify({ ok: true, ...result }, null, 2));
