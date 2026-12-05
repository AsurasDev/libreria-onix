import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../deploy-service.py', import.meta.url));
const python = process.env.PATH.split(delimiter).map(dir => join(dir, 'python3')).find(existsSync);

// A non-interactive caller (agent, CI) must be refused before arguments are parsed
// or Railway is called. The service name is invalid and `railway` is a fake that
// records the call, so a broken guard fails loudly instead of deploying.
test('deploy-service.py refuses callers without confirmation or without a terminal', () => {
  const bin = mkdtempSync(join(tmpdir(), 'deploy-guard-'));
  try {
    const marker = join(bin, 'called');
    writeFileSync(join(bin, 'railway'), `#!/bin/sh\ntouch "${marker}"\nexit 1\n`);
    chmodSync(join(bin, 'railway'), 0o755);
    for (const confirm of ['yes', 'no', undefined]) {
      const env = { PATH: bin, ...(confirm ? { CONFIRM_PRODUCTION: confirm } : {}) };
      const result = spawnSync(python, [script, 'no-existe', '--project', 'p', '--environment', 'e'],
        { env, input: '', encoding: 'utf8' });
      assert.equal(result.status, 1, result.stderr);
      assert.match(result.stderr, /^PROD_BLOCKED: /m);
      assert.equal(existsSync(marker), false);
    }
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
});
