import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { missingModuleNoteOf } from '../src/app/failed-modules.mts';
import { isLoadFailure, loadFailureOf } from '../src/app/switch-failures.mts';
import { designRootOf } from './sketch-actions.mts';
import { sketchStore } from './sketch-store.mts';
import { switchFailuresOf } from './sketch-clipped.mts';

const fixture = fileURLToPath(new URL('../e2e/fixture-project/', import.meta.url));

test('the missing-module note a cell reports reaches the agent through /api/switches (FD1)', async (context) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-switch-failures-')));
  context.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const server = await createServer({
    root: project,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
    plugins: [sketchStore(project)],
  });
  context.after(() => server.close());
  const http = createHttpServer(server.middlewares);
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  context.after(() => http.close());
  const { port } = http.address() as AddressInfo;
  const missing = '@design/elements/search-capsule';
  const failure = loadFailureOf(`${missingModuleNoteOf([missing])} (Failed to fetch dynamically imported module)`);

  const response = await fetch(`http://127.0.0.1:${port}/api/switches`, {
    method: 'POST',
    body: JSON.stringify({ product: 'tomflix', sketch: 'components-filmkarte', direction: 'a', failures: [failure] }),
  });
  assert.equal(response.status, 200, await response.text());

  const reported = switchFailuresOf(designRootOf(project), 'tomflix', 'components-filmkarte', 'a').filter(
    isLoadFailure,
  );
  assert.equal(reported.length, 1);
  assert.ok(reported[0]?.includes(missing), `the agent's failure names ${missing}: ${reported[0]}`);
});
