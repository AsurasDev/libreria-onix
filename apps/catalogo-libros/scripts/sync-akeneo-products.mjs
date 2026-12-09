import { akeneoClientFromEnvironment } from '../src/akeneo-client.mjs';
import { poolFromEnvironment, readBooks } from '../src/directus-read.mjs';
import { LOCALE } from '../src/akeneo-catalog.mjs';
import { lists } from '../src/codelists.mjs';
import { toAkeneoProduct } from '../src/akeneo-mapping.mjs';

const argument = (name) => {
  const found = process.argv.find((value) => value.startsWith(`--${name}=`));
  return found ? found.slice(name.length + 3) : null;
};

const since = argument('since');
const isbns = argument('isbn')?.split(',').map((value) => value.trim()).filter(Boolean) ?? null;
const log = (message) => process.stdout.write(`${message}\n`);

export async function syncProducts({ since = null, isbns = null, reportMissingIsbns = false } = {}) {
  const pool = poolFromEnvironment();
  const client = akeneoClientFromEnvironment();
  const report = {
    books: 0, options: 0,
    products: { ok: 0, failed: 0, errors: [] },
    associations: { ok: 0, failed: 0, errors: [] }
  };

  try {
    const books = await readBooks(pool, { since, isbns });
    report.books = books.length;
    if (reportMissingIsbns && isbns?.length) {
      const found = new Set(books.map(({ isbn13 }) => isbn13));
      report.missingIsbns = [...new Set(isbns)].filter((isbn) => !found.has(isbn));
    }
    if (!books.length) return report;

    const mapped = books.map(toAkeneoProduct);

    /* Las opciones dinámicas (editoriales, autores, colecciones) tienen que
       existir antes que el producto: Akeneo rechaza en silencio un valor de
       select cuya opción no está creada. */
    const optionsByAttribute = new Map();
    for (const { options } of mapped) {
      for (const [attribute, entries] of Object.entries(options)) {
        const current = optionsByAttribute.get(attribute) ?? new Map();
        for (const entry of entries) current.set(entry.code, entry.label);
        optionsByAttribute.set(attribute, current);
      }
    }

    const usedFormats = new Set(books.map(({ product_form }) => product_form));
    const knownFormats = lists.productForm.filter(({ value }) => usedFormats.has(value));
    if (knownFormats.length) {
      const attribute = 'onix_product_form';
      const existing = await client.codesOf(`attributes/${attribute}/options`);
      optionsByAttribute.set(attribute, new Map(knownFormats
        .filter(({ value }) => !existing.has(value))
        .map(({ value, text }) => [value, String(text).slice(0, 255)])));
    }

    for (const [attribute, entries] of optionsByAttribute) {
      if (!entries.size) continue;
      const payload = [...entries].map(([code, label]) => ({
        code,
        attribute,
        labels: { [LOCALE]: label }
      }));
      const summary = await client.upsertMany(`attributes/${attribute}/options`, payload, {
        label: attribute
      });
      report.options += summary.ok;
      if (summary.failed) {
        log(`  ⚠ ${attribute}: ${summary.failed} opciones fallidas → ${JSON.stringify(summary.errors.slice(0, 2))}`);
      }
    }

    /* Dos pasadas a propósito: las asociaciones referencian otros productos por
       identificador, y Akeneo rechaza la referencia si el destino todavía no
       existe. Primero se crean todos los productos, después se enlazan. */
    const withoutAssociations = mapped.map(({ product }) => {
      const { associations: _associations, ...rest } = product;
      return rest;
    });
    const summary = await client.upsertMany('products', withoutAssociations, { label: 'productos' });
    report.products = summary;

    const linked = mapped
      .filter(({ product }) => product.associations)
      .map(({ product }) => ({ identifier: product.identifier, associations: product.associations }));
    if (linked.length) {
      const associationSummary = await client.upsertMany('products', linked, { label: 'asociaciones' });
      report.associations = associationSummary;
      if (associationSummary.failed) {
        log(`  ⚠ asociaciones fallidas: ${JSON.stringify(associationSummary.errors.slice(0, 3))}`);
      }
    }

    return report;
  } finally {
    await pool.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (isbns?.length === 0) throw new Error('--isbn requiere al menos un ISBN.');
  const report = await syncProducts({ since, isbns, reportMissingIsbns: true });
  const missingIsbns = report.missingIsbns ?? [];
  log('\n── Sincronización de productos ──');
  log(`  libros leídos en Directus: ${report.books}`);
  if (missingIsbns.length) log(`  ISBN no encontrados en Directus: ${missingIsbns.join(', ')}`);
  log(`  opciones dinámicas: ${report.options}`);
  log(`  productos: ${report.products.ok} correctos, ${report.products.failed} fallidos`);
  if (report.products.failed) {
    log(`  errores:\n${JSON.stringify(report.products.errors, null, 2)}`);
  }
  log(`  asociaciones: ${report.associations.ok} correctas, ${report.associations.failed} fallidas`);
  process.exit(report.products.failed || missingIsbns.length ? 1 : 0);
}
