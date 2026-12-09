import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { studioUrlOf } from './cell-picture.mts';

test('a Studio that vite binds to ::1 only answers at its recorded URL', async (t) => {
  const server = createServer((_, reply) => reply.end());
  await new Promise<void>((done) => server.listen(0, '::1', done));
  t.after(() => server.close());

  const answer = await fetch(studioUrlOf(server.address() as AddressInfo), { method: 'HEAD' });

  assert.equal(answer.status, 200);
});
