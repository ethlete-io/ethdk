import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { createServer } from 'vite';
import { designRootOf, partHashOf, readJson } from './sketch-actions.mts';
import { mergedChangeTextOf } from './sketch-checking.mts';
import { sketchStore } from './sketch-store.mts';

const fixture = (name: string) =>
  readFileSync(new URL(`./__fixtures__/hoerbar-13/${name}.txt`, import.meta.url), 'utf8');
const TILE = fixture('episode-tile-placeholders.direction.component.ts');
const OLD_TILE = TILE.replace(/var\(--studio-placeholder-[\w-]+, (var\(--et-[\w-]+\))\)/gu, '$1').replace(
  '--tile-text: var(--et-surface-text)',
  '--tile-text: var(--et-surface-text-subtle)',
);

const mergeTile = async (t: import('node:test').TestContext, { coloursMerged }: { coloursMerged: boolean }) => {
  const project = mkdtempSync(join(tmpdir(), 'studio-v2-merged-colours-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const designRoot = designRootOf(project);
  const product = join(designRoot, 'hoerbar');
  const write = (file: string, content: string) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  };
  const sketch = (name: string, target: string, direction: string, extra: object = {}) => {
    write(
      join(product, 'sketches', name, 'sketch.json'),
      JSON.stringify({
        target,
        status: 'ready',
        direction: { variant: 'a', decidedAt: '2026-12-15T04:00:00Z' },
        ...extra,
      }),
    );
    write(join(product, 'sketches', name, 'a', 'direction.component.ts'), direction);
  };

  write(join(designRoot, 'config.json'), JSON.stringify({ products: { hoerbar: {} } }));
  write(join(product, 'foundations', 'colors', 'direction.component.ts'), fixture('colors.direction.component.ts'));
  write(join(product, 'components', 'episode-tile', 'direction.component.ts'), OLD_TILE);
  write(
    join(product, 'merged.json'),
    JSON.stringify({
      ...(coloursMerged ? { 'foundations/colors': { hash: 'seed', variant: 'a', decidedBy: 'user' } } : {}),
      'components/episode-tile': { hash: 'seed', variant: 'a', decidedBy: 'user' },
    }),
  );
  sketch('components-episode-tile.change', 'components/episode-tile', TILE, {
    change: { part: 'components/episode-tile', notes: [] },
  });
  sketch(
    'components-episode-row',
    'components/episode-row',
    "import { Component } from '@angular/core';\nimport TilePart from '@design/components/episode-tile';\n@Component({ selector: 'x', imports: [TilePart], template: '' })\nexport default class Direction {}\n",
  );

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
    body: JSON.stringify({ product: 'hoerbar', sketch: 'components-episode-tile.change' }),
  });
  const reply = (await response.json()) as { ok: boolean };
  assert.equal(reply.ok, true, JSON.stringify(reply));

  const partDir = join(product, 'components', 'episode-tile');
  const rowDir = join(product, 'sketches', 'components-episode-row');

  return {
    merged: readFileSync(join(partDir, 'direction.component.ts'), 'utf8'),
    recordedHash: readJson<Record<string, { hash: string }>>(join(product, 'merged.json'))['components/episode-tile']
      ?.hash,
    hash: partHashOf(partDir),
    baseChanged: mergedChangeTextOf(rowDir, readJson(join(rowDir, 'sketch.json'))),
  };
};

test('a part merged after the colours has no placeholder in its file, its hash or the base-changed text', async (t) => {
  const { merged, recordedHash, hash, baseChanged } = await mergeTile(t, { coloursMerged: true });

  assert.doesNotMatch(merged, /--studio-placeholder-/u);
  assert.match(merged, /--tile-text: var\(--et-surface-text\)/u);
  assert.equal(recordedHash, hash);
  assert.match(baseChanged, /code diff, old to new/u);
  assert.doesNotMatch(baseChanged, /--studio-placeholder-/u);
  assert.match(baseChanged, /\+\s+--tile-text: var\(--et-surface-text\);/u);
});

test('a part merged before the colours keeps its placeholders', async (t) => {
  const { merged, recordedHash, hash } = await mergeTile(t, { coloursMerged: false });

  assert.match(merged, /--studio-placeholder-text,/u);
  assert.equal(recordedHash, hash);
});
