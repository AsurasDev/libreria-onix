import { upsert } from './n8n-webhook-flow.mjs';

/**
 * Event Hook de Directus que avisa al flujo 04 de n8n cuando se crea o cambia
 * un texto descriptivo. Solo escucha `text_contents`: el clasificador escribe
 * en `book_subjects`, así que no puede dispararse a sí mismo. El filtro por
 * sinopsis (tipo 03) lo hace onix-sync en `POST /thema/events`.
 */

export const themaWebhookPath = 'onix-thema-v1';
export const themaWebhookFlowId = '26b68553-2919-49d2-a673-e086ef24b9fb';
export const themaWebhookOperationId = '24256010-5676-43a6-8a8a-3a0e7df73d88';

export const themaWebhookFlow = Object.freeze({
  id: themaWebhookFlowId,
  name: 'ONIX · Sinopsis → clasificación Thema (n8n)',
  icon: 'category',
  color: '#2F8F6B',
  description: 'Pide a n8n que proponga materias Thema cuando cambia la sinopsis de un libro.',
  status: 'active',
  trigger: 'event',
  accountability: 'all',
  options: Object.freeze({
    type: 'action',
    scope: Object.freeze(['items.create', 'items.update']),
    collections: Object.freeze(['text_contents'])
  })
});

export const themaWebhookOperation = Object.freeze({
  id: themaWebhookOperationId,
  name: 'Enviar evento firmado al clasificador',
  key: 'notificar_thema',
  type: 'request',
  position_x: 19,
  position_y: 1,
  flow: themaWebhookFlowId,
  resolve: null,
  reject: null,
  options: Object.freeze({
    method: 'POST',
    url: '{{$env.N8N_THEMA_WEBHOOK_URL}}',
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

export async function provisionThemaWebhookFlow(client) {
  const flow = await upsert(client, '/flows', themaWebhookFlowId, { ...themaWebhookFlow, operation: null });
  const operation = await upsert(client, '/operations', themaWebhookOperationId, themaWebhookOperation);
  await client.request(`/flows/${themaWebhookFlowId}`, {
    method: 'PATCH',
    body: { ...themaWebhookFlow, operation: themaWebhookOperationId }
  });
  return { flow, operation, flowId: themaWebhookFlowId, operationId: themaWebhookOperationId };
}
