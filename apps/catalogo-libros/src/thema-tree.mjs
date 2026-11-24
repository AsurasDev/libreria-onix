import { themaChoices, themaSchemeLabels } from './thema.mjs';

/**
 * Árbol navegable de Thema para el clasificador.
 *
 * La lista generada solo guarda código y encabezado. En Thema el padre de un
 * código es su prefijo propio más largo que también es un código (AFCC → AFC,
 * 1DDB-BE-B → 1DDB-BE), así que la jerarquía se reconstruye sin otra descarga.
 */

const schemeByPrefix = Object.freeze({
  '1': '94', '2': '95', '3': '96', '4': '97', '5': '98', '6': '99'
});

export const themaSchemeFor = (code) => schemeByPrefix[String(code)[0]] ?? '93';

const byCode = new Map(themaChoices.map((choice) => [choice.value, choice]));

const parentOf = (code) => {
  for (let length = code.length - 1; length > 0; length -= 1) {
    const candidate = code.slice(0, length).replace(/-$/, '');
    if (candidate !== code && byCode.has(candidate)) return candidate;
  }
  return null;
};

const parents = new Map();
const childrenByParent = new Map();
for (const { value } of themaChoices) {
  const parent = parentOf(value);
  parents.set(value, parent);
  const key = parent ?? `root:${themaSchemeFor(value)}`;
  if (!childrenByParent.has(key)) childrenByParent.set(key, []);
  childrenByParent.get(key).push(value);
}

const fold = (value) => String(value ?? '')
  .normalize('NFD')
  .replace(/\p{Diacritic}/gu, '')
  .toLowerCase()
  .trim();

const folded = themaChoices.map((choice) => ({
  ...choice,
  key: fold(`${choice.value} ${choice.text}`)
}));

const node = (code) => {
  const choice = byCode.get(code);
  return {
    code,
    heading: choice.text,
    scheme: themaSchemeFor(code),
    parent: parents.get(code),
    has_children: childrenByParent.has(code)
  };
};

export const themaSchemes = Object.freeze(Object.keys(themaSchemeLabels));

export const isThemaScheme = (scheme) => themaSchemes.includes(String(scheme));

export function lookupThema(code) {
  return byCode.has(code) ? node(code) : null;
}

export function themaPath(code) {
  if (!byCode.has(code)) return [];
  const path = [];
  for (let current = code; current; current = parents.get(current)) path.unshift(node(current));
  return path;
}

/** Hijos directos de `parent`; sin `parent`, las raíces del esquema. */
export function themaChildren({ parent = '', scheme = '93' } = {}) {
  if (parent) {
    if (!byCode.has(parent)) return null;
    return (childrenByParent.get(parent) ?? []).map(node);
  }
  if (!isThemaScheme(scheme)) return null;
  return (childrenByParent.get(`root:${scheme}`) ?? []).map(node);
}

/** Busca por código o encabezado, sin distinguir mayúsculas ni tildes. */
export function searchThema({ q = '', scheme = '', limit = 25 } = {}) {
  const terms = fold(q).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const max = Math.min(Math.max(Number(limit) || 25, 1), 100);
  const matches = [];
  for (const choice of folded) {
    if (scheme && themaSchemeFor(choice.value) !== String(scheme)) continue;
    if (!terms.every((term) => choice.key.includes(term))) continue;
    matches.push(node(choice.value));
    if (matches.length >= max) break;
  }
  return matches;
}
