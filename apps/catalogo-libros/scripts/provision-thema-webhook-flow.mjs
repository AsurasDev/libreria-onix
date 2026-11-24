import { clientFromEnvironment } from '../src/directus-client.mjs';
import { provisionThemaWebhookFlow } from '../src/thema-webhook-flow.mjs';

const client = clientFromEnvironment();
await client.login();

const result = await provisionThemaWebhookFlow(client);
console.log(JSON.stringify({ ok: true, ...result }, null, 2));
