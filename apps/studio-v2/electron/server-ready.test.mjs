import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localUrlOf, portLineOf, readPort } from './server-ready.mjs';

test('readPort accepts 0 so the OS picks the port, and the default 4510', () => {
  assert.equal(readPort({ STUDIO_V2_PORT: '0' }), 0);
  assert.equal(readPort({}), 4510);
  assert.equal(readPort({ STUDIO_V2_PORT: '4521' }), 4521);
});

test('readPort rejects a non-integer and a port above 65535', () => {
  assert.throws(() => readPort({ STUDIO_V2_PORT: '65536' }), /0 to 65535/u);
  assert.throws(() => readPort({ STUDIO_V2_PORT: 'abc' }), /0 to 65535/u);
});

test('localUrlOf reads the URL Vite bound, portLineOf names the port', () => {
  assert.equal(localUrlOf('  ➜  Local:   http://127.0.0.1:41873/'), 'http://127.0.0.1:41873/');
  assert.equal(localUrlOf('  ➜  Network: use --host to expose'), undefined);
  assert.equal(portLineOf('41873'), 'Studio v2 listening on port 41873');
});
