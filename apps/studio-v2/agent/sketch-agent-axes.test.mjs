import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { designRootOf, emptyDirectionSource, sketchDirOf, writeFileMaking } from '../server/sketch-actions.mts';

const fixture = new URL('../e2e/fixture-project/', import.meta.url);
const script = fileURLToPath(new URL('./sketch-agent.mjs', import.meta.url));
const product = 'tomflix';
const sketch = 'pages-overview-change';

const workOutLineOf = (t, axes) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-axes-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const dir = sketchDirOf(designRootOf(project), product, sketch);
  writeFileMaking(
    join(dir, 'sketch.json'),
    JSON.stringify({
      target: 'pages/overview',
      status: 'in progress',
      change: { part: 'pages/overview', notes: [] },
      mode: 'work-out',
      direction: { variant: 'a', decidedAt: '2026-12-09T00:00:00.000Z' },
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
      ...(axes ? { axes } : {}),
    }),
  );
  writeFileMaking(join(dir, 'a', 'direction.component.ts'), emptyDirectionSource('et-variant-overview-a'));

  const { status, stdout, stderr } = spawnSync(process.execPath, [script, 'open', '--product', product], {
    cwd: project,
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(status, 0, stderr);

  return stdout.split('\n').find((line) => line.includes(`${sketch} mode work-out`)) ?? '';
};

test('a page work-out without a pick draws one page per product width', (t) => {
  const line = workOutLineOf(t, null);

  assert.ok(
    line.includes(
      'Studio fans the page out along the product width: one cell per product width, so draw the page for every ' +
        'width with container queries.',
    ),
    line,
  );
});

test('a page work-out names the switches of the axes the user picked', (t) => {
  const line = workOutLineOf(t, { rows: 'density', columns: '@theme' });

  assert.ok(
    line.includes(
      'Studio fans the page out along the switch density and the theme: keep density in export const switches ' +
        'with every value it takes, and draw every value in every product theme.',
    ),
    line,
  );
});
