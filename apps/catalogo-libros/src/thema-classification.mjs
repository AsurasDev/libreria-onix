import { createHash } from 'node:crypto';
import { themaVersion } from './thema.mjs';
import { lookupThema, themaSchemeFor } from './thema-tree.mjs';
import {
  THEMA_PROMPT_VERSION,
  qualifierSchemes,
  themaClassificationSchema,
  themaSystemPrompt
} from './thema-prompt.mjs';

/**
 * Clasificación Thema asistida. El agente de n8n solo propone códigos; este
 * módulo decide si un libro necesita clasificarse, valida la propuesta contra
 * la lista oficial y la escribe en Directus sin tocar las materias manuales.
 */

export const SYNOPSIS_TEXT_TYPE = '03';
export const AI_ORIGIN = 'ai';
export const MANUAL_ORIGIN = 'manual';
const MAX_SYNOPSIS_CHARS = 6000;
const THEMA_SCHEMES = ['93', ...Object.keys(qualifierSchemes)];

const BOOK_FIELDS = [
  'id', 'isbn13', 'title', 'subtitle', 'product_form', 'page_count',
  'text_contents.text_type', 'text_contents.content', 'text_contents.language_code',
  'text_contents.sequence_number',
  'subjects.id', 'subjects.scheme_identifier', 'subjects.subject_code',
  'subjects.heading_text', 'subjects.is_main', 'subjects.origin', 'subjects.source_hash',
  'values.value_group', 'values.value_type', 'values.value_code', 'values.value_text'
].join(',');

export const stripHtml = (html) => String(html ?? '')
  .replace(/<\s*(br|\/p|\/div|\/li)\s*\/?>/gi, '\n')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/[ \t]+/g, ' ')
  .replace(/\s*\n\s*/g, '\n')
  .trim();

const isManual = (subject) => (subject.origin ?? MANUAL_ORIGIN) !== AI_ORIGIN;
const isThemaRow = (subject) => THEMA_SCHEMES.includes(String(subject.scheme_identifier));

function isValidThemaRow(subject) {
  const code = String(subject.subject_code ?? '').trim().toUpperCase();
  const item = lookupThema(code);
  return !!item && item.scheme === String(subject.scheme_identifier) && (item.scheme === '93' || code.length > 1);
}

export function synopsisOf(book) {
  const texts = (book.text_contents ?? [])
    .filter((text) => text.text_type === SYNOPSIS_TEXT_TYPE && stripHtml(text.content))
    .sort((a, b) => (a.sequence_number ?? 0) - (b.sequence_number ?? 0));
  return texts.length ? stripHtml(texts[0].content).slice(0, MAX_SYNOPSIS_CHARS) : '';
}

export const sourceHash = (book) => createHash('sha256')
  .update(JSON.stringify([
    THEMA_PROMPT_VERSION, book.title ?? '', book.subtitle ?? '', synopsisOf(book)
  ]))
  .digest('hex');

/** Motivo por el que un libro no se clasifica, o `null` si debe clasificarse. */
export function skipReason(book, { missingOnly = false } = {}) {
  const subjects = book.subjects ?? [];
  if (missingOnly && subjects.some(isValidThemaRow)) return 'thema-existente';
  if (!synopsisOf(book)) return 'sin-sinopsis';
  if (subjects.some((subject) => isManual(subject) && subject.is_main && isThemaRow(subject))) {
    return 'principal-manual';
  }
  if (missingOnly) return null;
  const hash = sourceHash(book);
  const aiRows = subjects.filter((subject) => !isManual(subject));
  // Sin principal Thema el libro sigue pendiente aunque el texto no cambiara
  // (por ejemplo, si alguien borró la principal IA y dejó los calificadores).
  const hasMain = subjects.some((subject) => subject.is_main && isThemaRow(subject));
  if (hasMain && aiRows.length && aiRows.every((subject) => subject.source_hash === hash)) {
    return 'sin-cambios';
  }
  return null;
}

/** La propuesta no puede aplicarse sin intervención editorial. */
export class ThemaConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ThemaConflictError';
  }
}

export function buildContext(book, { missingOnly = false } = {}) {
  const reason = skipReason(book, { missingOnly });
  const audiences = (book.values ?? [])
    .filter((value) => value.value_group === 'audience')
    .map((value) => value.value_text ?? value.value_code)
    .filter(Boolean);
  const current = (book.subjects ?? []).filter(isThemaRow).map((subject) => ({
    scheme: subject.scheme_identifier,
    code: subject.subject_code,
    heading: subject.heading_text,
    is_main: Boolean(subject.is_main),
    origin: subject.origin ?? MANUAL_ORIGIN
  }));
  return {
    book_id: book.id,
    isbn13: book.isbn13 ?? null,
    ...(missingOnly ? { missing_only: true } : {}),
    needs_classification: reason === null,
    skip_reason: reason,
    source_hash: sourceHash(book),
    prompt_version: THEMA_PROMPT_VERSION,
    thema_version: themaVersion,
    system_prompt: themaSystemPrompt,
    output_schema: themaClassificationSchema,
    book: {
      title: book.title ?? '',
      subtitle: book.subtitle ?? '',
      product_form: book.product_form ?? null,
      page_count: book.page_count ?? null,
      audiences,
      synopsis: synopsisOf(book)
    },
    current_subjects: current
  };
}

/** Texto de usuario que n8n entrega al agente. */
export function userMessage(context) {
  const { book } = context;
  return [
    `Título: ${book.title}`,
    book.subtitle ? `Subtítulo: ${book.subtitle}` : null,
    book.product_form ? `Formato ONIX: ${book.product_form}` : null,
    book.page_count ? `Páginas: ${book.page_count}` : null,
    book.audiences.length ? `Audiencias ONIX: ${book.audiences.join(', ')}` : null,
    '',
    'Sinopsis:',
    book.synopsis
  ].filter((line) => line !== null).join('\n');
}

const checkScore = (errors, label, entry) => {
  if (typeof entry.confidence !== 'number' || entry.confidence < 0 || entry.confidence > 1) {
    errors.push(`${label}: la confianza debe ser un número entre 0 y 1.`);
  }
  if (typeof entry.rationale !== 'string' || !entry.rationale.trim()) {
    errors.push(`${label}: falta la justificación.`);
  }
};

/**
 * Valida la salida del agente. Devuelve `{ ok, errors, rows }`, donde `rows`
 * son las materias normalizadas con el encabezado oficial.
 */
export function validateClassification(output) {
  const errors = [];
  const rows = [];
  if (!output || typeof output !== 'object') {
    return { ok: false, errors: ['La clasificación debe ser un objeto JSON.'], rows };
  }

  const main = output.main;
  if (!main || typeof main !== 'object') {
    errors.push('Falta la materia principal (main).');
  } else {
    const code = String(main.code ?? '').trim();
    const entry = lookupThema(code);
    if (!entry) errors.push(`main: ${code || '(vacío)'} no existe en Thema ${themaVersion}.`);
    else if (entry.scheme !== '93') errors.push(`main: ${code} es un calificador, no una materia.`);
    checkScore(errors, 'main', main);
    if (entry && entry.scheme === '93') rows.push({ ...entry, is_main: true, confidence: main.confidence, rationale: main.rationale });
  }

  const qualifiers = output.qualifiers ?? [];
  if (!Array.isArray(qualifiers)) {
    errors.push('qualifiers debe ser una lista.');
  } else {
    const seen = new Set();
    for (const [index, qualifier] of qualifiers.entries()) {
      const label = `qualifiers[${index}]`;
      const scheme = String(qualifier?.scheme ?? '');
      const code = String(qualifier?.code ?? '').trim();
      if (!qualifierSchemes[scheme]) {
        errors.push(`${label}: el esquema ${scheme || '(vacío)'} no es un calificador 94–99.`);
        continue;
      }
      if (seen.has(scheme)) errors.push(`${label}: ya hay un calificador del esquema ${scheme}.`);
      seen.add(scheme);
      const entry = lookupThema(code);
      if (!entry) errors.push(`${label}: ${code || '(vacío)'} no existe en Thema ${themaVersion}.`);
      else if (themaSchemeFor(code) !== scheme) errors.push(`${label}: ${code} no pertenece al esquema ${scheme}.`);
      else if (code.length === 1) errors.push(`${label}: ${code} es un título de sección y no se asigna.`);
      checkScore(errors, label, qualifier);
      if (entry && themaSchemeFor(code) === scheme && code.length > 1) {
        rows.push({ ...entry, is_main: false, confidence: qualifier.confidence, rationale: qualifier.rationale });
      }
    }
  }

  return { ok: errors.length === 0, errors, rows: errors.length ? [] : rows };
}

/** UUID v5 (RFC 4122) para que reintentar una clasificación no duplique filas. */
export function stableSubjectId(bookId, code) {
  const namespace = Buffer.from('6ba7b8119dad11d180b400c04fd430c8', 'hex');
  const hash = createHash('sha1').update(namespace).update(`book_subjects:${bookId}:${code}`).digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function fetchBook(client, bookId) {
  // Directus responde 403 (no 404) a un id inexistente.
  const response = await client.exists(
    `/items/books/${encodeURIComponent(bookId)}?fields=${encodeURIComponent(BOOK_FIELDS)}`,
    { forbiddenAsMissing: true }
  );
  return response?.data ?? null;
}

/**
 * Sustituye las materias IA del libro. Las manuales no se tocan, y si ya hay
 * una principal manual la propuesta no se marca como principal. `book` debe
 * leerse justo antes de aplicar (ver `withBookLock` en las rutas) para que
 * una clasificación posterior reemplace a la anterior en lugar de sumarse.
 */
export async function applyClassification(client, book, rows, { hash, now = new Date(), missingOnly = false } = {}) {
  const subjects = book.subjects ?? [];
  const replaceableSubjects = missingOnly ? subjects.filter(isThemaRow) : subjects;
  const manualCodes = new Set(replaceableSubjects.filter(isManual).map((subject) => subject.subject_code));
  const hasManualMain = subjects.some((subject) => isManual(subject) && subject.is_main && isThemaRow(subject));
  const previous = replaceableSubjects.filter((subject) => !isManual(subject)).map((subject) => subject.id);
  const main = rows.find((row) => row.is_main);
  if (main && !hasManualMain && manualCodes.has(main.code)) {
    throw new ThemaConflictError(
      `La materia principal propuesta (${main.code}) ya existe como fila manual no principal; márcala como principal en Directus.`
    );
  }

  const created = rows
    .filter((row) => !manualCodes.has(row.code))
    .map((row) => ({
      id: stableSubjectId(book.id, row.code),
      book_id: book.id,
      scheme_identifier: row.scheme,
      scheme_version: themaVersion,
      subject_code: row.code,
      heading_text: row.heading,
      is_main: row.is_main && !hasManualMain,
      origin: AI_ORIGIN,
      confidence: Math.round(row.confidence * 1000) / 1000,
      rationale: String(row.rationale).trim().slice(0, 500),
      source_hash: hash,
      classified_at: now.toISOString()
    }));

  if (previous.length) {
    await client.request('/items/book_subjects', { method: 'DELETE', body: previous });
  }
  if (created.length) {
    await client.request('/items/book_subjects', { method: 'POST', body: created });
  }
  return {
    deleted: previous.length,
    created: created.map(({ id, scheme_identifier, subject_code, is_main }) => ({
      id, scheme_identifier, subject_code, is_main
    }))
  };
}

const withSynopsis = {
  text_contents: { _some: { _and: [
    { text_type: { _eq: SYNOPSIS_TEXT_TYPE } },
    { content: { _nempty: true } }
  ] } }
};
const pendingLimit = (limit) => Math.floor(Math.min(Math.max(Number(limit) || 50, 1), 200));

/**
 * Libros con sinopsis y sin materia principal Thema. `offset` permite avanzar
 * más allá de libros que fallan una y otra vez.
 */
export async function listPending(client, { limit = 50, offset = 0 } = {}) {
  const max = pendingLimit(limit);
  const skip = Math.max(Number(offset) || 0, 0);
  const filter = {
    _and: [
      withSynopsis,
      { subjects: { _none: { _and: [{ is_main: { _eq: true } }, { scheme_identifier: { _in: THEMA_SCHEMES } }] } } }
    ]
  };
  const query = new URLSearchParams({
    fields: 'id,isbn13',
    limit: String(max),
    offset: String(skip),
    sort: 'isbn13',
    filter: JSON.stringify(filter)
  });
  const response = await client.request(`/items/books?${query}`);
  return (response?.data ?? []).map((book) => ({ book_id: book.id, isbn13: book.isbn13 ?? null }));
}

/** Pagina los libros por ID, con independencia de sus materias y sinopsis. */
export async function listMissingThema(client, { limit = 50, after = '0' } = {}) {
  const offset = Number(after);
  const query = new URLSearchParams({
    fields: 'id,isbn13,text_contents.text_type,text_contents.content,text_contents.sequence_number,subjects.scheme_identifier,subjects.subject_code,subjects.is_main,subjects.origin',
    limit: String(pendingLimit(limit)),
    offset: String(offset),
    sort: 'id'
  });
  const response = await client.request(`/items/books?${query}`);
  const books = response?.data;
  if (!Array.isArray(books)) throw new Error('Directus no devolvió la página de libros.');
  const next = offset + books.length;
  if (!Number.isSafeInteger(next)) throw new Error('El cursor de libros supera el rango admitido.');
  return {
    mode: 'missing-only',
    items: books.filter((book) => !skipReason(book, { missingOnly: true }))
      .map((book) => ({ book_id: book.id, isbn13: book.isbn13 ?? null })),
    next_cursor: books.length ? String(next) : null
  };
}

/**
 * Traduce un evento de Directus sobre `text_contents` a los libros cuya
 * sinopsis (tipo 03) se creó o cambió.
 */
export async function booksFromEvent(client, event) {
  if (event?.collection !== 'text_contents') return [];
  const keys = [...new Set([...(event.keys ?? []), event.key].filter(Boolean).map(String))];
  if (!keys.length) return [];
  const query = new URLSearchParams({
    fields: 'book_id',
    limit: String(keys.length),
    filter: JSON.stringify({ _and: [{ id: { _in: keys } }, { text_type: { _eq: SYNOPSIS_TEXT_TYPE } }] })
  });
  const response = await client.request(`/items/text_contents?${query}`);
  const ids = new Set((response?.data ?? []).map((row) => row.book_id).filter(Boolean));
  return [...ids].map((bookId) => ({ book_id: bookId }));
}
