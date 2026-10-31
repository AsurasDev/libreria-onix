import { randomBytes } from 'node:crypto';
import { chmod, readFile, writeFile } from 'node:fs/promises';

const envPath = new URL('../.env', import.meta.url);
let source = await readFile(envPath, 'utf8');
const keys = ['MEDUSA_ADMIN_PASSWORD', 'DIRECTUS_MEDUSA_TOKEN'];
const generated = [];

for (const key of keys) {
  const pattern = new RegExp(`^${key}=.*$`, 'm');
  const current = source.match(pattern)?.[0]?.slice(key.length + 1).replace(/^"|"$/g, '');
  if (current) continue;
  const line = `${key}="${randomBytes(36).toString('base64url')}"`;
  source = pattern.test(source)
    ? source.replace(pattern, line)
    : `${source.trimEnd()}\n${line}\n`;
  generated.push(key);
}

await writeFile(envPath, source, { mode: 0o600 });
await chmod(envPath, 0o600);
process.stdout.write(JSON.stringify({ generated, protectedMode: '0600' }) + '\n');
