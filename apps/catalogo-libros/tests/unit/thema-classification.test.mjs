import assert from 'node:assert/strict';
import test from 'node:test';
import { lookupThema, searchThema, themaChildren, themaPath, themaSchemeFor } from '../../src/thema-tree.mjs';
import {
  AI_ORIGIN,
  applyClassification,
  booksFromEvent,
  buildContext,
  listMissingThema,
  listPending,
  skipReason,
  sourceHash,
  stableSubjectId,
  stripHtml,
  ThemaConflictError,
  userMessage,
  validateClassification
} from '../../src/thema-classification.mjs';
import { THEMA_PROMPT_VERSION, themaClassificationSchema } from '../../src/thema-prompt.mjs';
import {
  themaWebhookFlow,
  themaWebhookOperation,
  themaWebhookPath,
  provisionThemaWebhookFlow
} from '../../src/thema-webhook-flow.mjs';
import { handleThemaRequest, withBookLock } from '../../src/thema-routes.mjs';

const BOOK_ID = '0b1f6c1e-0000-4000-8000-000000000001';

const book = (overrides = {}) => ({
  id: BOOK_ID,
  isbn13: '9780000000002',
  title: 'El río del olvido',
  subtitle: 'Una novela',
  product_form: 'BC',
  page_count: 320,
  text_contents: [
    { text_type: '02', content: '<p>Corta</p>', sequence_number: 1 },
    { text_type: '03', content: '<p>Una familia de <b>Antioquia</b> en el siglo XIX.</p><p>Guerra &amp; memoria.</p>', sequence_number: 1 }
  ],
  subjects: [],
  values: [{ value_group: 'audience', value_code: '01', value_text: 'General' }],
  ...overrides
});

const valid = () => ({
  main: { code: 'FV', confidence: 0.9, rationale: 'Novela ambientada en el siglo XIX.' },
  qualifiers: [
    { scheme: '94', code: '1KLSC', confidence: 0.7, rationale: 'Transcurre en Colombia.' },
    { scheme: '96', code: '3MN', confidence: 0.6, rationale: 'Siglo XIX.' }
  ]
});

class FakeDirectus {
  constructor({ books = {}, texts = [] } = {}) {
    this.books = books;
    this.texts = texts;
    this.calls = [];
  }

  async exists(path, options = {}) {
    assert.deepEqual(options, { forbiddenAsMissing: true }, 'Directus responde 403 a ids inexistentes');
    this.calls.push(['GET', path]);
    const id = decodeURIComponent(path.split('/')[3].split('?')[0]);
    return this.books[id] ? { data: this.books[id] } : null;
  }

  async request(path, options = {}) {
    this.calls.push([options.method ?? 'GET', path, options.body]);
    if (path.startsWith('/items/text_contents')) {
      const filter = JSON.parse(new URL(`http://x${path}`).searchParams.get('filter'));
      const keys = filter._and[0].id._in;
      return { data: this.texts.filter((row) => keys.includes(row.id) && row.text_type === '03') };
    }
    if (path.startsWith('/items/books?')) return { data: [{ id: BOOK_ID, isbn13: '9780000000002' }] };
    return { data: null };
  }
}

test('el árbol Thema reconstruye la jerarquía desde los prefijos', () => {
  assert.equal(themaSchemeFor('FV'), '93');
  assert.equal(themaSchemeFor('1KLSC'), '94');
  assert.equal(themaSchemeFor('6AA'), '99');
  const roots = themaChildren({ scheme: '93' }).map((node) => node.code);
  assert.ok(roots.includes('F') && roots.includes('J'));
  assert.ok(roots.every((code) => code.length === 1));
  assert.deepEqual(themaChildren({ scheme: '94' }).map((node) => node.code), ['1']);
  assert.ok(themaChildren({ parent: 'F' }).every((node) => node.parent === 'F'));
  assert.equal(themaChildren({ parent: 'NO-EXISTE' }), null);
  assert.equal(themaChildren({ scheme: '12' }), null);
  const path = themaPath('1DDB-BE-B').map((node) => node.code);
  assert.deepEqual(path, ['1', '1D', '1DD', '1DDB', '1DDB-BE-B']);
  assert.deepEqual(themaPath('ZZZ'), []);
  assert.equal(lookupThema('FV').has_children, false);
  assert.equal(lookupThema('1KLSC').has_children, true);
  assert.equal(lookupThema('1KLSC-CO-A').parent, '1KLSC');
});

test('la búsqueda ignora tildes y mayúsculas y filtra por esquema', () => {
  const results = searchThema({ q: 'FICCION historica' });
  assert.ok(results.some((node) => node.code === 'FV'));
  const places = searchThema({ q: 'colombia', scheme: '94' });
  assert.ok(places.length > 0 && places.every((node) => node.scheme === '94'));
  assert.deepEqual(searchThema({ q: '   ' }), []);
  assert.equal(searchThema({ q: 'a', limit: 500 }).length, 100);
});

test('el contexto limpia la sinopsis 03 y entrega prompt y esquema', () => {
  assert.equal(stripHtml('<p>a&nbsp;b</p><p>c &amp; d</p>'), 'a b\nc & d');
  const context = buildContext(book());
  assert.equal(context.needs_classification, true);
  assert.equal(context.skip_reason, null);
  assert.equal(context.book.synopsis, 'Una familia de Antioquia en el siglo XIX.\nGuerra & memoria.');
  assert.deepEqual(context.book.audiences, ['General']);
  assert.equal(context.prompt_version, THEMA_PROMPT_VERSION);
  assert.deepEqual(context.output_schema, themaClassificationSchema);
  assert.match(context.system_prompt, /thema_hijos/);
  assert.match(userMessage(context), /^Título: El río del olvido\nSubtítulo: Una novela/);
});

test('no se clasifica sin sinopsis, con principal manual ni si nada cambió', () => {
  assert.equal(skipReason(book({ text_contents: [] })), 'sin-sinopsis');
  assert.equal(skipReason(book({ text_contents: [{ text_type: '03', content: '<p> </p>' }] })), 'sin-sinopsis');
  assert.equal(skipReason(book({
    subjects: [{ scheme_identifier: '93', subject_code: 'FBA', is_main: true, origin: null }]
  })), 'principal-manual');
  const current = book();
  const hash = sourceHash(current);
  assert.equal(skipReason({ ...current, subjects: [{ scheme_identifier: '93', subject_code: 'FV', is_main: true, origin: AI_ORIGIN, source_hash: hash }] }), 'sin-cambios');
  assert.equal(skipReason({ ...current, subjects: [{ scheme_identifier: '93', subject_code: 'FV', is_main: true, origin: AI_ORIGIN, source_hash: 'viejo' }] }), null);
  // Sin principal (se borró la IA y quedó un calificador) vuelve a clasificarse.
  assert.equal(skipReason({ ...current, subjects: [{ scheme_identifier: '94', subject_code: '1KLSC', is_main: false, origin: AI_ORIGIN, source_hash: hash }] }), null);
  // Una principal manual de otro esquema (p. ej. BIC) no bloquea Thema.
  assert.equal(skipReason(book({ subjects: [{ scheme_identifier: '12', subject_code: 'F', is_main: true }] })), null);
});

test('un libro con datos mínimos produce contexto y mensaje sin campos vacíos', () => {
  const minimal = {
    id: BOOK_ID,
    text_contents: [{ text_type: '03', content: 'Solo sinopsis.' }, { text_type: '03', content: null }],
    values: [{ value_group: 'audience', value_code: '06' }, { value_group: 'audience' }],
    subjects: [{ scheme_identifier: '93', subject_code: 'FV', heading_text: 'Ficción histórica' }]
  };
  assert.equal(stripHtml(undefined), '');
  const context = buildContext(minimal);
  assert.equal(context.isbn13, null);
  assert.deepEqual(context.book, {
    title: '', subtitle: '', product_form: null, page_count: null, audiences: ['06'], synopsis: 'Solo sinopsis.'
  });
  assert.deepEqual(context.current_subjects, [{
    scheme: '93', code: 'FV', heading: 'Ficción histórica', is_main: false, origin: 'manual'
  }]);
  assert.equal(userMessage(context), 'Título: \nAudiencias ONIX: 06\n\nSinopsis:\nSolo sinopsis.');
  assert.equal(skipReason({ id: BOOK_ID }), 'sin-sinopsis');
  assert.equal(buildContext({ id: BOOK_ID, text_contents: minimal.text_contents }).current_subjects.length, 0);
  assert.equal(sourceHash({ text_contents: minimal.text_contents }), sourceHash({ ...minimal, title: '' }));
});

test('la validación nombra los códigos y esquemas vacíos', () => {
  const empty = validateClassification({ main: { confidence: 0.5, rationale: 'x' }, qualifiers: [{}, { scheme: '94', confidence: 0.5, rationale: 'x' }] });
  assert.match(empty.errors.join('\n'), /main: \(vacío\) no existe/);
  assert.match(empty.errors.join('\n'), /qualifiers\[0\]: el esquema \(vacío\)/);
  assert.match(empty.errors.join('\n'), /qualifiers\[1\]: \(vacío\) no existe/);
  assert.equal(validateClassification({ main: valid().main, qualifiers: null }).ok, true);
});

test('Directus sin datos devuelve listas vacías y aplicar sin materias previas solo crea', async () => {
  const silent = { request: async () => null };
  assert.deepEqual(await listPending(silent), []);
  assert.deepEqual(await booksFromEvent(silent, { collection: 'text_contents', key: 't1' }), []);
  const client = new FakeDirectus();
  const { rows } = validateClassification({ main: valid().main });
  const result = await applyClassification(client, { id: BOOK_ID }, rows, { hash: 'h' });
  assert.deepEqual(result, { deleted: 0, created: [{ id: stableSubjectId(BOOK_ID, 'FV'), scheme_identifier: '93', subject_code: 'FV', is_main: true }] });
  const limits = new FakeDirectus();
  await listPending(limits, { limit: 'x', offset: -5 });
  const query = new URL(`http://x${limits.calls[0][1]}`).searchParams;
  assert.deepEqual([query.get('limit'), query.get('offset')], ['50', '0']);
});

test('la validación acepta una principal y un calificador por esquema', () => {
  const result = validateClassification(valid());
  assert.equal(result.ok, true, result.errors.join('\n'));
  assert.deepEqual(result.rows.map((row) => [row.scheme, row.code, row.is_main]), [
    ['93', 'FV', true], ['94', '1KLSC', false], ['96', '3MN', false]
  ]);
  assert.equal(result.rows[0].heading, lookupThema('FV').heading);
  assert.equal(validateClassification({ main: valid().main }).ok, true);
});

test('la validación rechaza códigos inventados, esquemas cruzados y duplicados', () => {
  const cases = [
    [null, /objeto JSON/],
    [{ qualifiers: [] }, /principal/],
    [{ ...valid(), main: { code: 'ZZZ9', confidence: 0.5, rationale: 'x' } }, /no existe/],
    [{ ...valid(), main: { code: '1KLSC', confidence: 0.5, rationale: 'x' } }, /calificador/],
    [{ ...valid(), main: { code: 'FV', confidence: 1.5, rationale: 'x' } }, /confianza/],
    [{ ...valid(), main: { code: 'FV', confidence: 0.5, rationale: ' ' } }, /justificación/],
    [{ ...valid(), qualifiers: 'no' }, /lista/],
    [{ ...valid(), qualifiers: [{ scheme: '93', code: 'FV', confidence: 0.5, rationale: 'x' }] }, /94–99/],
    [{ ...valid(), qualifiers: [{ scheme: '95', code: '1KLSC', confidence: 0.5, rationale: 'x' }] }, /no pertenece/],
    [{ ...valid(), qualifiers: [{ scheme: '94', code: '1', confidence: 0.5, rationale: 'x' }] }, /título de sección/],
    [{
      ...valid(),
      qualifiers: [
        { scheme: '94', code: '1KLSC', confidence: 0.5, rationale: 'x' },
        { scheme: '94', code: '1DDB', confidence: 0.5, rationale: 'x' }
      ]
    }, /ya hay un calificador/]
  ];
  for (const [input, pattern] of cases) {
    const result = validateClassification(input);
    assert.equal(result.ok, false, JSON.stringify(input));
    assert.deepEqual(result.rows, []);
    assert.match(result.errors.join('\n'), pattern);
  }
});

test('aplicar sustituye solo las filas IA y respeta las manuales', async () => {
  const client = new FakeDirectus();
  const current = book({
    subjects: [
      { id: 'manual-1', scheme_identifier: '94', subject_code: '1KLSC', is_main: false, origin: 'manual' },
      { id: 'ia-vieja', scheme_identifier: '93', subject_code: 'FBA', is_main: true, origin: AI_ORIGIN }
    ]
  });
  const { rows } = validateClassification(valid());
  const now = new Date('2026-11-24T12:00:00Z');
  const result = await applyClassification(client, current, rows, { hash: 'h1', now });

  assert.deepEqual(client.calls[0], ['DELETE', '/items/book_subjects', ['ia-vieja']]);
  const [method, path, created] = client.calls[1];
  assert.equal(method, 'POST');
  assert.equal(path, '/items/book_subjects');
  // 1KLSC ya existe como manual: no se duplica.
  assert.deepEqual(created.map((row) => row.subject_code), ['FV', '3MN']);
  assert.deepEqual(created[0], {
    id: stableSubjectId(BOOK_ID, 'FV'),
    book_id: BOOK_ID,
    scheme_identifier: '93',
    scheme_version: '1.6',
    subject_code: 'FV',
    heading_text: lookupThema('FV').heading,
    is_main: true,
    origin: AI_ORIGIN,
    confidence: 0.9,
    rationale: 'Novela ambientada en el siglo XIX.',
    source_hash: 'h1',
    classified_at: '2026-11-24T12:00:00.000Z'
  });
  assert.equal(result.deleted, 1);
  assert.equal(result.created.length, 2);
});

test('con una principal manual la propuesta IA no se marca como principal', async () => {
  const client = new FakeDirectus();
  const current = book({ subjects: [{ id: 'm', scheme_identifier: '93', subject_code: 'FBA', is_main: true }] });
  const { rows } = validateClassification(valid());
  await applyClassification(client, current, rows, { hash: 'h' });
  assert.equal(client.calls.length, 1, 'sin filas IA previas no se borra nada');
  assert.ok(client.calls[0][2].every((row) => row.is_main === false));
});

test('una principal propuesta que ya es manual no principal se rechaza sin escribir', async () => {
  const client = new FakeDirectus();
  const current = book({ subjects: [{ id: 'm', scheme_identifier: '93', subject_code: 'FV', is_main: false }] });
  const { rows } = validateClassification(valid());
  await assert.rejects(applyClassification(client, current, rows, { hash: 'h' }), ThemaConflictError);
  assert.deepEqual(client.calls, []);
});

test('el candado por libro serializa las escrituras solapadas', async () => {
  const order = [];
  let release;
  const first = withBookLock('b', async () => {
    order.push('a:inicio');
    await new Promise((resolve) => { release = resolve; });
    order.push('a:fin');
    return 'a';
  });
  const second = withBookLock('b', async () => { order.push('b'); return 'b'; });
  const other = withBookLock('otro', async () => { order.push('otro'); return 'otro'; });
  assert.equal(await other, 'otro');
  release();
  assert.deepEqual(await Promise.all([first, second]), ['a', 'b']);
  assert.deepEqual(order, ['a:inicio', 'otro', 'a:fin', 'b']);
  await assert.rejects(withBookLock('b', async () => { throw new Error('x'); }), /x/);
  assert.equal(await withBookLock('b', async () => 'sigue'), 'sigue');
});

test('los ids de las filas IA son UUID v5 estables', () => {
  const id = stableSubjectId(BOOK_ID, 'FV');
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(id, stableSubjectId(BOOK_ID, 'FV'));
  assert.notEqual(id, stableSubjectId(BOOK_ID, 'FBA'));
});

test('los eventos de Directus se traducen a libros con sinopsis', async () => {
  const client = new FakeDirectus({
    texts: [
      { id: 't1', text_type: '03', book_id: BOOK_ID },
      { id: 't2', text_type: '02', book_id: 'otro' }
    ]
  });
  assert.deepEqual(await booksFromEvent(client, { collection: 'books', keys: ['t1'] }), []);
  assert.deepEqual(await booksFromEvent(client, { collection: 'text_contents' }), []);
  assert.deepEqual(
    await booksFromEvent(client, { collection: 'text_contents', keys: ['t1', 't2'], key: 't1' }),
    [{ book_id: BOOK_ID }]
  );
});

test('el lote pide libros con sinopsis y sin principal Thema', async () => {
  const client = new FakeDirectus();
  const pending = await listPending(client, { limit: 9999 });
  assert.deepEqual(pending, [{ book_id: BOOK_ID, isbn13: '9780000000002' }]);
  const query = new URL(`http://x${client.calls[0][1]}`).searchParams;
  assert.equal(query.get('limit'), '200');
  const filter = JSON.parse(query.get('filter'));
  assert.deepEqual(filter._and[0], { text_contents: { _some: { _and: [
    { text_type: { _eq: '03' } }, { content: { _nempty: true } }
  ] } } });
  assert.equal(query.get('offset'), '0');
  await listPending(client, { limit: 10, offset: 50 });
  assert.equal(new URL(`http://x${client.calls[1][1]}`).searchParams.get('offset'), '50');
  assert.deepEqual(filter._and[1].subjects._none._and[1].scheme_identifier._in, ['93', '94', '95', '96', '97', '98', '99']);
});

test('el lote manual conserva códigos Thema válidos, incluidas las filas no principales', () => {
  for (const [scheme, code] of [['93', ' fv '], ['94', '1KLSC']]) {
    const context = buildContext(book({
      subjects: [{ scheme_identifier: scheme, subject_code: code, is_main: false, origin: AI_ORIGIN }]
    }), { missingOnly: true });
    assert.equal(context.missing_only, true);
    assert.equal(context.needs_classification, false);
    assert.equal(context.skip_reason, 'thema-existente');
  }

  const sameSynopsis = book();
  assert.equal(skipReason(book({
    subjects: [{
      scheme_identifier: '93', subject_code: 'ZZZ9', is_main: true,
      origin: AI_ORIGIN, source_hash: sourceHash(sameSynopsis)
    }]
  }), { missingOnly: true }), null, 'una asignación IA inválida sigue pendiente');
  assert.equal(skipReason(book({
    subjects: [{ scheme_identifier: '93', subject_code: 'ZZZ9', is_main: true, origin: 'manual' }]
  }), { missingOnly: true }), 'principal-manual', 'se respeta la revisión editorial');
});

test('el cursor manual avanza por todas las filas, incluso en páginas parciales o sin candidatos', async () => {
  const second = '0b1f6c1e-0000-4000-8000-000000000002';
  const third = '0b1f6c1e-0000-4000-8000-000000000003';
  const pages = [
    [book({ subjects: [{ scheme_identifier: '93', subject_code: 'FV' }] })],
    [
      book({ id: second, text_contents: [{ text_type: '03', content: '<p>&nbsp;</p>' }] }),
      book({ id: third, isbn13: '9780000000003', subjects: [{ scheme_identifier: '12', subject_code: 'FV' }] })
    ],
    []
  ];
  const queries = [];
  const client = {
    async request(path) {
      queries.push(new URL(`http://x${path}`).searchParams);
      return { data: pages.shift() };
    }
  };
  const firstPage = await listMissingThema(client, { limit: 999 });
  assert.deepEqual(firstPage, { mode: 'missing-only', items: [], next_cursor: '1' });
  assert.equal(queries[0].get('limit'), '200');
  assert.equal(queries[0].get('sort'), 'id');
  assert.equal(queries[0].get('offset'), '0');
  assert.equal(queries[0].has('filter'), false, 'la pertenencia a la página no depende de la sinopsis o las materias');
  const nextPage = await listMissingThema(client, { limit: 200, after: firstPage.next_cursor });
  assert.deepEqual(nextPage, {
    mode: 'missing-only',
    items: [{ book_id: third, isbn13: '9780000000003' }],
    next_cursor: '3'
  });
  assert.equal(queries[1].get('offset'), '1');
  assert.equal(queries[1].get('sort'), 'id');
  assert.equal(queries[1].has('filter'), false);
  assert.deepEqual(await listMissingThema(client, { after: nextPage.next_cursor }), {
    mode: 'missing-only', items: [], next_cursor: null
  });
  assert.equal(queries[2].get('offset'), '3');
  await assert.rejects(listMissingThema({ request: async () => ({ data: [book()] }) }, {
    after: String(Number.MAX_SAFE_INTEGER)
  }), /cursor.*supera/);
});

test('las rutas manuales validan el cursor y vuelven a comprobar la ausencia de Thema al guardar', async () => {
  const client = new FakeDirectus({ books: { [BOOK_ID]: book() } });
  const call = (method, path, body) => handleThemaRequest({
    method, url: new URL(`http://x${path}`), body, directus: async () => client
  });
  for (const after of ['invalido', '-1', '-0', '1.5', '01', '1%0a', '9e2', '9007199254740992']) {
    assert.equal((await call('GET', `/thema/pending?missing_only=1&after=${after}`)).status, 400);
  }
  assert.deepEqual(client.calls, []);
  assert.deepEqual((await call('GET', '/thema/pending?missing_only=1&after=')).body, {
    mode: 'missing-only', items: [], next_cursor: '1'
  });
  const ctx = await call('GET', `/thema/books/${BOOK_ID}/context?missing_only=1`);
  assert.equal(ctx.body.missing_only, true);
  assert.equal(ctx.body.needs_classification, true);

  client.books[BOOK_ID] = book({
    subjects: [{ scheme_identifier: '93', subject_code: 'FV', is_main: false, origin: AI_ORIGIN }]
  });
  const saved = await call('POST', `/thema/books/${BOOK_ID}/classification`, {
    source_hash: ctx.body.source_hash, classification: valid(), missing_only: true
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body, { book_id: BOOK_ID, needs_classification: false, skip_reason: 'thema-existente' });
  assert.equal((await call('GET', `/thema/books/${BOOK_ID}/context?missing_only=1`)).body.needs_classification, false);
  assert.ok(client.calls.every(([method]) => method === 'GET'));
});

test('el guardado manual sustituye el Thema IA inválido y conserva filas de otros esquemas', async () => {
  const candidate = book({
    subjects: [
      { id: 'ai-bic', scheme_identifier: '12', subject_code: 'FV', origin: AI_ORIGIN },
      { id: 'manual-bic', scheme_identifier: '12', subject_code: 'FV', origin: 'manual' },
      { id: 'invalido', scheme_identifier: '93', subject_code: 'ZZZ9', origin: AI_ORIGIN }
    ]
  });
  const client = new FakeDirectus({ books: { [BOOK_ID]: candidate } });
  const call = (body) => handleThemaRequest({
    method: 'POST', url: new URL(`http://x/thema/books/${BOOK_ID}/classification`),
    body, directus: async () => client
  });
  assert.equal((await call({ missing_only: 'true', classification: valid() })).status, 400);
  assert.equal((await call({ missing_only: true, classification: {} })).status, 422);
  assert.equal((await call({ missing_only: true, source_hash: 'obsoleta', classification: valid() })).status, 409);
  assert.ok(client.calls.every(([method]) => method === 'GET'));
  const applied = await call({ missing_only: true, source_hash: sourceHash(candidate), classification: valid() });
  assert.equal(applied.status, 200);
  assert.equal(applied.body.created.length, 3);
  assert.deepEqual(client.calls.filter(([method]) => method === 'DELETE'), [
    ['DELETE', '/items/book_subjects', ['invalido']]
  ]);
});

test('las rutas del clasificador validan antes de escribir', async () => {
  const client = new FakeDirectus({ books: { [BOOK_ID]: book() } });
  const directus = async () => client;
  const call = (method, path, body) => handleThemaRequest({
    method, url: new URL(`http://x${path}`), body, directus
  });

  assert.equal((await call('GET', '/thema/children?scheme=93')).body.items.length, 20);
  assert.equal((await call('GET', '/thema/children?parent=NOPE')).status, 404);
  assert.equal((await call('POST', '/thema/children')).status, 405);
  assert.equal((await call('GET', '/thema/search')).status, 400);
  assert.equal((await call('GET', '/thema/search?q=x&scheme=55')).status, 400);
  assert.ok((await call('GET', '/thema/search?q=poes%C3%ADa')).body.items.length > 0);
  assert.equal((await call('GET', '/thema/nada')).status, 404);
  assert.equal((await call('GET', '/thema/validate')).status, 405);
  const checked = await call('POST', '/thema/validate', { classification: valid() });
  assert.equal(checked.body.ok, true);
  assert.equal(checked.body.subjects[0].heading, lookupThema('FV').heading);
  const rejected = await call('POST', '/thema/validate', { main: { code: '1KLSC', confidence: 1, rationale: 'x' } });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.ok, false);
  assert.match(rejected.body.errors[0], /calificador/);
  assert.equal((await call('GET', `/thema/books/${BOOK_ID}/classification`)).status, 405);
  assert.equal((await call('GET', '/thema/books/desconocido/context')).status, 404);

  const context = await call('GET', `/thema/books/${BOOK_ID}/context`);
  assert.equal(context.status, 200);
  assert.equal(context.body.needs_classification, true);
  assert.match(context.body.user_message, /Sinopsis:/);

  const stale = await call('POST', `/thema/books/${BOOK_ID}/classification`, {
    source_hash: 'otro', classification: valid()
  });
  assert.equal(stale.status, 409);

  const invalid = await call('POST', `/thema/books/${BOOK_ID}/classification`, {
    source_hash: context.body.source_hash,
    classification: { main: { code: 'ZZZ9', confidence: 1, rationale: 'x' } }
  });
  assert.equal(invalid.status, 422);
  assert.match(invalid.body.errors[0], /no existe/);
  assert.equal(client.calls.some(([method]) => method === 'POST'), false);

  assert.equal((await call('GET', '/thema/children?scheme=12')).status, 404);
  assert.match((await call('GET', '/thema/children?scheme=12')).body.error, /Esquema 12/);
  assert.equal((await call('POST', '/thema/search?q=x')).status, 405);
  assert.equal((await call('POST', '/thema/pending')).status, 405);
  assert.equal((await call('GET', '/thema/events')).status, 405);
  const pending = await call('GET', '/thema/pending?limit=5&offset=10');
  assert.deepEqual(pending.body.items, [{ book_id: BOOK_ID, isbn13: '9780000000002' }]);
  assert.equal((await call('POST', '/thema/events', { collection: 'books' })).body.items.length, 0);
  assert.equal((await call('POST', '/thema/books/desconocido/classification', { classification: valid() })).status, 404);

  const conflicted = new FakeDirectus({ books: { [BOOK_ID]: book({
    subjects: [{ id: 'm', scheme_identifier: '93', subject_code: 'FV', is_main: false }]
  }) } });
  const conflict = await handleThemaRequest({
    method: 'POST', url: new URL(`http://x/thema/books/${BOOK_ID}/classification`),
    body: { classification: valid() }, directus: async () => conflicted
  });
  assert.equal(conflict.status, 409);
  assert.match(conflict.body.error, /márcala como principal/);
  const broken = { ...client, exists: client.exists.bind(client), request: async () => { throw new Error('Directus caído'); } };
  await assert.rejects(handleThemaRequest({
    method: 'POST', url: new URL(`http://x/thema/books/${BOOK_ID}/classification`),
    body: { classification: valid() }, directus: async () => broken
  }), /Directus caído/);

  const applied = await call('POST', `/thema/books/${BOOK_ID}/classification`, {
    source_hash: context.body.source_hash, classification: valid()
  });
  assert.equal(applied.status, 200);
  assert.equal(applied.body.created.length, 3);
});

test('el flujo de Directus solo escucha textos descriptivos', async () => {
  assert.equal(themaWebhookPath, 'onix-thema-v1');
  assert.deepEqual(themaWebhookFlow.options.collections, ['text_contents']);
  assert.deepEqual(themaWebhookFlow.options.scope, ['items.create', 'items.update']);
  assert.equal(themaWebhookOperation.options.url, '{{$env.N8N_THEMA_WEBHOOK_URL}}');
  assert.equal(themaWebhookOperation.options.headers.at(-1).value, '{{$env.DIRECTUS_WEBHOOK_SECRET}}');

  const store = new Map();
  const client = {
    exists: async (path) => store.get(path) ?? null,
    request: async (path, options) => {
      const key = options.method === 'POST' ? `${path}/${options.body.id}` : path;
      store.set(key, { ...(store.get(key) ?? {}), ...options.body });
      return { data: options.body };
    }
  };
  const first = await provisionThemaWebhookFlow(client);
  assert.deepEqual([first.flow, first.operation], ['created', 'created']);
  const second = await provisionThemaWebhookFlow(client);
  assert.deepEqual([second.flow, second.operation], ['updated', 'updated']);
  assert.equal(store.get(`/flows/${themaWebhookFlow.id}`).operation, themaWebhookOperation.id);
});

test('book_subjects añade columnas de procedencia sin romper las filas existentes', async () => {
  const { collections } = await import('../../src/schema.mjs');
  const subjects = collections.find((item) => item.collection === 'book_subjects');
  const fields = new Map(subjects.fields.map((item) => [item.field, item]));
  const origin = fields.get('origin');
  assert.equal(origin.schema.default_value, 'manual');
  assert.equal(origin.schema.is_nullable, true);
  assert.deepEqual(origin.meta.options.choices.map((item) => item.value), ['manual', 'ai']);
  assert.equal(fields.get('confidence').type, 'decimal');
  assert.equal(fields.get('rationale').type, 'text');
  assert.equal(fields.get('source_hash').meta.hidden, true);
  assert.equal(fields.get('classified_at').type, 'timestamp');
  assert.ok(['confidence', 'rationale', 'source_hash', 'classified_at']
    .every((name) => fields.get(name).schema.is_nullable));
});
