import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { executeModule } from '../support/module.mjs';

function io() {
  const writes = [];
  return { writes, imports: { 'node:fs/promises': { writeFile: async (...args) => writes.push(args) },
    'node:url': { fileURLToPath } } };
}
const code = (value, label = 'Description') => `<Code><CodeValue>${value}</CodeValue><CodeDescription>${label}</CodeDescription></Code>`;

test('Thema download validates issue and completeness before replacing the generated artifact', async () => {
  const cases = [
    ['<IssueNumber>1.5</IssueNumber>', /1.6/],
    ['<IssueNumber>1.6</IssueNumber>' + code('A') + code('A'), /duplicado/],
    ['<IssueNumber>1.6</IssueNumber>' + code('A', ''), /sin valor/],
    ['<IssueNumber>1.6</IssueNumber>' + code('A'), /incompleta/],
  ];
  for (const [xml, message] of cases) {
    const state = io();
    const run = await executeModule(new URL('../../scripts/sync-thema.mjs', import.meta.url), {
      ...state, globals: { fetch: async () => new Response(xml) },
    });
    assert.match(run.error?.message ?? '', message);
    assert.equal(state.writes.length, 0);
  }
  const state = io();
  const xml = '<IssueNumber>1.6</IssueNumber><LastUpdated>2025</LastUpdated>' + Array.from({ length: 9000 }, (_, i) => code('C' + i, 'A &amp; B &#x41; &#65; &quot; &apos; &lt; &gt;')).join('');
  const run = await executeModule(new URL('../../scripts/sync-thema.mjs', import.meta.url), { ...state, globals: { fetch: async () => new Response(xml) } });
  assert.equal(run.error, undefined);
  assert.equal(state.writes.length, 1);
  assert(state.writes[0][0].endsWith('thema-codelist.generated.mjs'));
  assert(state.writes[0][1].includes('A & B A A'));
  const failed = await executeModule(new URL('../../scripts/sync-thema.mjs', import.meta.url), { ...io(), globals: { fetch: async () => new Response('', { status: 503 }) } });
  assert.match(failed.error?.message ?? '', /503/);
});

function listHtml(number, issue = 70) {
  return `Listas de códigos ONIX versión ${issue}
    <tr id="es_${number}_active" class="active"><td class="code">A</td><td class="preflabel"><a href="#">A &amp; B</a></td></tr>
    <tr id="es_${number}_fallback" class="active"><td class="code">B</td><td class="preflabel">Plain<br>comment</td></tr>
    <tr id="es_${number}_retired" class="deprecated"><td class="code">OLD</td><td class="preflabel">Old</td></tr>
    <tr id="es_${number}_empty" class="active"><td class="preflabel">No code</td></tr>`;
}

test('ONIX download excludes deprecated and empty rows and writes one consistent issue', async () => {
  const state = io();
  const run = await executeModule(new URL('../../scripts/sync-onix-codelists.mjs', import.meta.url), {
    ...state, globals: { fetch: async url => new Response(listHtml(url.split('/').at(-1))) },
  });
  assert.equal(run.error, undefined);
  assert.equal(state.writes.length, 1);
  const content = state.writes[0][1];
  assert(content.includes('onixIssue = 70'));
  assert(content.includes('A & B')); assert(content.includes('Plain'));
  assert(!content.includes('"OLD"'));
});

test('ONIX transport failures, missing issue/choices and mixed issues never replace the artifact', async () => {
  for (const response of [
    () => new Response('', { status: 503 }),
    () => new Response('missing issue'),
    () => new Response('Listas de códigos ONIX versión 70'),
    url => new Response(listHtml(url.split('/').at(-1), url.endsWith('/1') ? 69 : 70)),
  ]) {
    const state = io();
    const run = await executeModule(new URL('../../scripts/sync-onix-codelists.mjs', import.meta.url), { ...state, globals: { fetch: async url => response(url) } });
    assert(run.error); assert.equal(state.writes.length, 0);
  }
});
