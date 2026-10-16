import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const pnpmDirectory = '/server/node_modules/.pnpm';
const packageDirectory = (await readdir(pnpmDirectory)).find((entry) =>
  entry.startsWith('@medusajs+modules-sdk@2.15.3_')
);

if (!packageDirectory) {
  throw new Error('No se encontró @medusajs/modules-sdk 2.15.3 para aplicar el parche local.');
}

const target = path.join(
  pnpmDirectory,
  packageDirectory,
  'node_modules/@medusajs/modules-sdk/dist/medusa-app.js'
);
const source = await readFile(target, 'utf8');

const original = `            const lockKey = \`db-module-migration:\${migrationOptions.moduleKey}\`;
            await lockKnex.transaction(async (trx) => {
                await trx.raw(\`SELECT pg_advisory_xact_lock(hashtext(?))\`, [lockKey]);
                if (action === "revert") {
                    await medusa_module_1.MedusaModule.migrateDown(migrationOptions, migrationNames);
                }
                else if (action === "run") {
                    const ranMigrationsResult = await medusa_module_1.MedusaModule.migrateUp(migrationOptions);
                    // Store for revert if anything goes wrong later
                    executedResolutions.push([
                        moduleResolution,
                        ranMigrationsResult?.map((r) => r.name) ?? [],
                    ]);
                }
                else {
                    await medusa_module_1.MedusaModule.migrateGenerate(migrationOptions);
                }
            });`;

const replacement = `            const lockKey = \`db-module-migration:\${migrationOptions.moduleKey}\`;
            const migrateModule = async () => {
                if (action === "revert") {
                    await medusa_module_1.MedusaModule.migrateDown(migrationOptions, migrationNames);
                }
                else if (action === "run") {
                    const ranMigrationsResult = await medusa_module_1.MedusaModule.migrateUp(migrationOptions);
                    // Store for revert if anything goes wrong later
                    executedResolutions.push([
                        moduleResolution,
                        ranMigrationsResult?.map((r) => r.name) ?? [],
                    ]);
                }
                else {
                    await medusa_module_1.MedusaModule.migrateGenerate(migrationOptions);
                }
            };
            if (process.env.MEDUSA_LOCAL_QEMU_MIGRATION === "1") {
                await migrateModule();
            }
            else {
                await lockKnex.transaction(async (trx) => {
                    await trx.raw(\`SELECT pg_advisory_xact_lock(hashtext(?))\`, [lockKey]);
                    await migrateModule();
                });
            }`;

if (!source.includes(original)) {
  throw new Error('El migrador de Medusa cambió; se rechaza aplicar un parche ambiguo.');
}

await writeFile(target, source.replace(original, replacement));
console.log(`Migrador local parcheado: ${target}`);
