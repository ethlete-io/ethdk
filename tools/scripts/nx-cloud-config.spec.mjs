import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseEnv } from 'node:util';

test('the workspace .env disables Nx Cloud', () => {
  const env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));

  assert.equal(env.NX_NO_CLOUD, 'true');
});
