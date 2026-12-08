import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const migrations = new URL('../schema/migrations/', import.meta.url);
const connectionString = process.env.DIRECTUS_DATABASE_URL;

async function migrate() {
  if (!connectionString) {
    throw new Error('Falta DIRECTUS_DATABASE_URL para las migraciones de extractores.');
  }

  const files = (await readdir(migrations, { withFileTypes: true }))
    .filter(file => file.isFile() && /^register-[a-z0-9-]+-extractor\.sql$/.test(file.name))
    .map(file => file.name)
    .sort();
  if (files.length === 0) {
    throw new Error('El despliegue no contiene migraciones de extractores.');
  }

  const client = new pg.Client({
    connectionString,
    connectionTimeoutMillis: 5000,
    query_timeout: 30000,
    application_name: 'publisher-extractor-migrations',
  });
  let step = 'conexión a PostgreSQL';
  try {
    await client.connect();
    for (const file of files) {
      step = file;
      await client.query(await readFile(new URL(file, migrations), 'utf8'));
      console.log(JSON.stringify({ status: 'publisher_extractor_migration_ready', file }));
    }
  } catch (error) {
    // No imprimir la URL ni el contexto del error devuelto por el servidor.
    throw new Error(`Migración de extractores fallida en ${step} (${error.code ?? 'error de ejecución'}).`);
  } finally {
    await client.end();
  }
}

try {
  await migrate();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
