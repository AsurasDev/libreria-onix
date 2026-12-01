import { collections } from './schema.mjs';
import { provisionThemaWebhookFlow } from './thema-webhook-flow.mjs';

/**
 * Aprovisionamiento de la clasificación Thema al arrancar onix-sync.
 *
 * A diferencia de `npm run bootstrap`, solo crea lo que falta: las columnas IA
 * de `book_subjects` se añaden si no existen y nunca se modifican, así que los
 * ajustes hechos a mano en Directus sobreviven a cada despliegue. El Flow sí se
 * reescribe, porque su definición vive solo en `thema-webhook-flow.mjs`.
 * Nunca lanza: un fallo se registra y el servicio sigue sincronizando Akeneo.
 */

export const themaSubjectFields = Object.freeze([
  'origin', 'confidence', 'rationale', 'source_hash', 'classified_at'
]);

const subjectsDefinition = collections.find(({ collection }) => collection === 'book_subjects');

export async function hasAdminAccess(client) {
  const me = await client.request(
    '/users/me?fields=role.policies.policy.admin_access,policies.policy.admin_access'
  );
  const policies = [...(me.data?.role?.policies ?? []), ...(me.data?.policies ?? [])];
  return policies.some((access) => access.policy?.admin_access === true);
}

// `origin` va primero: las condiciones de `confidence` y `rationale` lo leen.
export async function ensureThemaFields(client) {
  const result = {};
  for (const name of themaSubjectFields) {
    // Con admin_access verificado, un 403 de Directus significa "no existe".
    if (await client.exists(`/fields/book_subjects/${name}`, { forbiddenAsMissing: true })) {
      result[name] = 'existing';
      continue;
    }
    const definition = subjectsDefinition.fields.find(({ field }) => field === name);
    await client.request('/fields/book_subjects', { method: 'POST', body: definition });
    result[name] = 'created';
  }
  return result;
}

export async function provisionThema({ connect, log = console }) {
  try {
    const client = await connect();
    if (!await hasAdminAccess(client)) {
      throw new Error('El usuario de Directus de onix-sync necesita una política con admin_access.');
    }
    const fields = await ensureThemaFields(client);
    const { flow, operation } = await provisionThemaWebhookFlow(client);
    const result = { ok: true, fields, flow, operation };
    log.log(JSON.stringify({ event: 'thema-provision', ...result }));
    return result;
  } catch (error) {
    log.error(JSON.stringify({ event: 'thema-provision', ok: false, error: error.message }));
    return { ok: false, error: error.message };
  }
}

export function startThemaProvision({ enabled, connect, log = console }) {
  if (!enabled) return { status: () => 'disabled', done: Promise.resolve({ skipped: true }) };
  let status = 'pending';
  const done = provisionThema({ connect, log }).then((result) => {
    status = result.ok ? 'ok' : 'failed';
    return result;
  });
  return { status: () => status, done };
}
