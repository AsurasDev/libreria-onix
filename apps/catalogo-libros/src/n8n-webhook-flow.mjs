import { collections } from './schema.mjs';

export const n8nWebhookPath = 'onix-directus-akeneo-v1';
export const n8nWebhookFlowId = '6016979c-1c81-4e0c-a647-84120eb16d7c';
export const n8nWebhookOperationId = '3e41c003-8678-4c2c-a516-52a47f8d2fd2';
export const n8nWebhookFlowName = 'ONIX · Cambios de catálogo → n8n';

export const n8nWebhookCollections = Object.freeze(
  collections.map(({ collection }) => collection).sort()
);

export const n8nWebhookFlow = Object.freeze({
  id: n8nWebhookFlowId,
  name: n8nWebhookFlowName,
  icon: 'webhook',
  color: '#6B5CFF',
  description: 'Notifica cambios ONIX a n8n en tiempo real; no usa programación periódica.',
  status: 'active',
  trigger: 'event',
  accountability: 'all',
  options: Object.freeze({
    type: 'action',
    scope: Object.freeze(['items.create', 'items.update']),
    collections: n8nWebhookCollections
  })
});

export const n8nWebhookOperation = Object.freeze({
  id: n8nWebhookOperationId,
  name: 'Enviar evento firmado a n8n',
  key: 'notificar_n8n',
  type: 'request',
  position_x: 19,
  position_y: 1,
  flow: n8nWebhookFlowId,
  resolve: null,
  reject: null,
  options: Object.freeze({
    method: 'POST',
    url: '{{$env.N8N_DIRECTUS_WEBHOOK_URL}}',
    headers: Object.freeze([
      Object.freeze({ header: 'Content-Type', value: 'application/json' }),
      Object.freeze({
        header: 'X-Onix-Webhook-Secret',
        value: '{{$env.DIRECTUS_WEBHOOK_SECRET}}'
      })
    ]),
    body: '{{$trigger}}'
  })
});

export const upsert = async (client, endpoint, id, definition) => {
  const current = await client.exists(`${endpoint}/${id}`, { forbiddenAsMissing: true });
  if (!current) {
    await client.request(endpoint, { method: 'POST', body: definition });
    return 'created';
  }
  await client.request(`${endpoint}/${id}`, { method: 'PATCH', body: definition });
  return 'updated';
};

/**
 * Instala de forma idempotente el Event Hook de Directus que llama al webhook
 * productivo de n8n. URL y secreto se resuelven desde la allow-list de `$env`,
 * por lo que ninguno de los dos queda copiado en el repositorio ni en el Flow.
 */
export async function provisionN8nWebhookFlow(client) {
  const flowDefinition = { ...n8nWebhookFlow, operation: null };
  const flow = await upsert(client, '/flows', n8nWebhookFlowId, flowDefinition);
  const operation = await upsert(
    client,
    '/operations',
    n8nWebhookOperationId,
    n8nWebhookOperation
  );
  await client.request(`/flows/${n8nWebhookFlowId}`, {
    method: 'PATCH',
    body: { ...n8nWebhookFlow, operation: n8nWebhookOperationId }
  });

  return {
    flow,
    operation,
    flowId: n8nWebhookFlowId,
    operationId: n8nWebhookOperationId,
    collections: n8nWebhookCollections.length,
    scopes: [...n8nWebhookFlow.options.scope]
  };
}
