import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { createServer } from 'vite';
import { designRootOf } from './sketch-actions.mts';
import { sketchStore } from './sketch-store.mts';

const directionUsing = (family: string) =>
  "import { Component } from '@angular/core';\n" +
  `@Component({ selector: 'x', template: '<p>Folge</p>', styles: [":host { font-family: '${family}', sans-serif; }"] })\n` +
  'export default class Direction {}\n';

test('a merge removes the fonts only the dropped directions used and keeps every other font', async (t) => {
  const project = mkdtempSync(join(tmpdir(), 'studio-v2-merge-fonts-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const designRoot = designRootOf(project);
  const product = join(designRoot, 'hoerbar');
  const write = (file: string, content: string) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  };
  const fonts = join(product, 'assets', 'fonts');
  for (const file of [
    'inter-400-normal.woff2',
    'dm-sans-400-normal.woff2',
    'dm-sans-700-normal.woff2',
    'space-grotesk-400-normal.woff2',
    'fraunces-400-normal.woff2',
  ])
    write(join(fonts, file), 'wOF2');

  write(join(designRoot, 'config.json'), JSON.stringify({ products: { hoerbar: {} } }));
  write(join(product, 'merged.json'), '{}');
  const tile = join(product, 'sketches', 'components-episode-tile');
  write(
    join(tile, 'sketch.json'),
    JSON.stringify({
      target: 'components/episode-tile',
      status: 'ready',
      direction: { variant: 'a', decidedAt: '2026-12-15T04:00:00Z' },
    }),
  );
  write(join(tile, 'a', 'direction.component.ts'), directionUsing('Inter'));
  write(join(tile, 'b', 'direction.component.ts'), directionUsing('DM Sans'));
  const other = join(product, 'sketches', 'components-player-bar');
  write(join(other, 'sketch.json'), JSON.stringify({ target: 'components/player-bar', status: 'drawing' }));
  write(join(other, 'c', 'direction.component.ts'), directionUsing('Space Grotesk'));

  const server = await createServer({
    root: project,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
    plugins: [sketchStore(project, join(project, 'sdk'))],
  });
  t.after(() => server.close());
  const http = createHttpServer(server.middlewares);
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  t.after(() => http.close());
  const { port } = http.address() as AddressInfo;

  const response = await fetch(`http://127.0.0.1:${port}/api/merge`, {
    method: 'POST',
    body: JSON.stringify({ product: 'hoerbar', sketch: 'components-episode-tile' }),
  });
  const reply = (await response.json()) as { ok: boolean };
  assert.equal(reply.ok, true, JSON.stringify(reply));

  assert.ok(existsSync(join(product, 'components', 'episode-tile')), 'the part is merged');
  assert.equal(existsSync(join(fonts, 'dm-sans-400-normal.woff2')), false, 'dm-sans 400 is removed');
  assert.equal(existsSync(join(fonts, 'dm-sans-700-normal.woff2')), false, 'dm-sans 700 is removed');
  assert.ok(existsSync(join(fonts, 'inter-400-normal.woff2')), 'the merged part keeps its font');
  assert.ok(existsSync(join(fonts, 'space-grotesk-400-normal.woff2')), 'an open sketch keeps its font');
  assert.ok(existsSync(join(fonts, 'fraunces-400-normal.woff2')), 'a font nothing used before the merge stays');
});
