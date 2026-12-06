import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const sandbox = readFileSync(new URL('./sandbox.sh', import.meta.url), 'utf8');

test('the default allowlist holds the host of the token refresh', () => {
  const hosts = sandbox.match(/allow=\$\{SANDBOX_ALLOW_HOSTS:-([^}]*)\}/)[1].split(',');
  assert.ok(hosts.includes('platform.claude.com'));
  assert.ok(hosts.includes('api.anthropic.com'));
});

test('NO_PROXY and no_proxy keep IPv6 loopback off the proxy', () => {
  for (const name of ['NO_PROXY', 'no_proxy']) {
    const entries = sandbox.match(new RegExp(`--setenv ${name} (\\S+)`))[1].split(',');
    assert.deepEqual(entries.slice(0, 2), ['localhost', '127.0.0.1']);
    assert.ok(entries.includes('::1'));
    assert.ok(entries.includes('[::1]'));
  }
});
