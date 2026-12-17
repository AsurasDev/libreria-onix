import {
  applyClassification,
  booksFromEvent,
  buildContext,
  fetchBook,
  listMissingThema,
  listPending,
  skipReason,
  sourceHash,
  ThemaConflictError,
  userMessage,
  validateClassification
} from './thema-classification.mjs';
import { isThemaScheme, searchThema, themaChildren } from './thema-tree.mjs';

/**
 * Rutas HTTP del clasificador Thema. Las dos primeras son las herramientas del
 * agente de n8n; las demás leen el libro y escriben la propuesta validada.
 * `directus` es una función que devuelve un DirectusClient autenticado.
 */

const ok = (body) => ({ status: 200, body });
const fail = (status, error, extra = {}) => ({ status, body: { error, ...extra } });
const BOOK_ROUTE = /^\/thema\/books\/([^/]+)\/(context|classification)$/;

export async function handleThemaRequest({ method, url, body, directus }) {
  const params = url.searchParams;

  if (url.pathname === '/thema/children') {
    if (method !== 'GET') return fail(405, 'Usa GET.');
    const scheme = params.get('scheme') || '93';
    const parent = (params.get('parent') || '').trim();
    const items = themaChildren({ parent, scheme });
    if (!items) return fail(404, parent ? `El código ${parent} no existe.` : `Esquema ${scheme} no válido.`);
    return ok({ parent: parent || null, scheme, items });
  }

  if (url.pathname === '/thema/search') {
    if (method !== 'GET') return fail(405, 'Usa GET.');
    const scheme = params.get('scheme') || '';
    if (scheme && !isThemaScheme(scheme)) return fail(400, `Esquema ${scheme} no válido.`);
    const q = params.get('q') || '';
    if (!q.trim()) return fail(400, 'Falta el parámetro q.');
    return ok({ q, scheme: scheme || null, items: searchThema({ q, scheme, limit: params.get('limit') }) });
  }

  if (url.pathname === '/thema/validate') {
    if (method !== 'POST') return fail(405, 'Usa POST.');
    const candidate = body?.classification ?? body;
    const { ok: valid, errors, rows } = validateClassification(candidate);
    return ok({
      ok: valid,
      errors,
      subjects: rows.map(({ scheme, code, heading, is_main }) => ({ scheme, code, heading, is_main }))
    });
  }

  if (url.pathname === '/thema/pending') {
    if (method !== 'GET') return fail(405, 'Usa GET.');
    const missingOnly = params.get('missing_only') === '1';
    const after = params.get('after') || '0';
    const offset = Number(after);
    if (missingOnly && (!Number.isSafeInteger(offset) || offset < 0 || String(offset) !== after)) {
      return fail(400, 'Cursor de libros no válido.');
    }
    const client = await directus();
    if (missingOnly) return ok(await listMissingThema(client, { limit: params.get('limit'), after }));
    return ok({
      items: await listPending(client, { limit: params.get('limit'), offset: params.get('offset') })
    });
  }

  if (url.pathname === '/thema/events') {
    if (method !== 'POST') return fail(405, 'Usa POST.');
    const client = await directus();
    return ok({ items: await booksFromEvent(client, body) });
  }

  const match = url.pathname.match(BOOK_ROUTE);
  if (!match) return fail(404, 'Ruta no encontrada.');
  const [, rawId, action] = match;
  const bookId = decodeURIComponent(rawId);
  const expected = action === 'context' ? 'GET' : 'POST';
  if (method !== expected) return fail(405, `Usa ${expected}.`);

  const client = await directus();

  if (action === 'context') {
    const book = await fetchBook(client, bookId);
    if (!book) return fail(404, `No existe el libro ${bookId}.`);
    const context = buildContext(book, { missingOnly: params.get('missing_only') === '1' });
    return ok({ ...context, user_message: userMessage(context) });
  }

  if (body?.missing_only !== undefined && typeof body.missing_only !== 'boolean') {
    return fail(400, 'missing_only debe ser booleano.');
  }
  const missingOnly = body?.missing_only === true;
  const validation = validateClassification(body?.classification);
  if (!missingOnly && !validation.ok) return fail(422, 'Clasificación no válida.', { errors: validation.errors });

  // Lee y escribe dentro del candado: una ejecución solapada (webhook y lote,
  // o dos guardados seguidos) ve las filas IA de la anterior y las sustituye.
  return withBookLock(bookId, async () => {
    const book = await fetchBook(client, bookId);
    if (!book) return fail(404, `No existe el libro ${bookId}.`);
    if (missingOnly) {
      const reason = skipReason(book, { missingOnly });
      if (reason) return ok({ book_id: book.id, needs_classification: false, skip_reason: reason });
      if (!validation.ok) return fail(422, 'Clasificación no válida.', { errors: validation.errors });
    }
    const hash = sourceHash(book);
    if (body?.source_hash && body.source_hash !== hash) {
      return fail(409, 'La sinopsis cambió mientras se clasificaba; vuelve a pedir el contexto.', {
        source_hash: hash
      });
    }
    try {
      const result = await applyClassification(client, book, validation.rows, { hash, missingOnly });
      return ok({ book_id: book.id, source_hash: hash, ...result });
    } catch (error) {
      if (error instanceof ThemaConflictError) return fail(409, error.message);
      throw error;
    }
  });
}

// onix-sync corre como una sola instancia (igual que su cola de
// sincronización), así que un candado en memoria por libro basta.
const locks = new Map();
export async function withBookLock(bookId, task) {
  const previous = locks.get(bookId) ?? Promise.resolve();
  const current = previous.catch(() => {}).then(task);
  const tail = current.catch(() => {});
  locks.set(bookId, tail);
  try {
    return await current;
  } finally {
    if (locks.get(bookId) === tail) locks.delete(bookId);
  }
}
