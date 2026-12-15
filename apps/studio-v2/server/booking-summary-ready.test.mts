import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runningStudioOf } from './running-studio.mts';

test('ready without a running Studio refuses the drawn Radwerk 12 booking summary', (t) => {
  const project = mkdtempSync(join(tmpdir(), 'radwerk-12-ready-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const designRoot = join(project, '.ethlete', 'design');
  const product = 'radwerk';
  const part = 'components/booking-summary';
  const sketch = 'components-booking-summary';
  const sketchFile = `${product}/sketches/${sketch}/sketch.json`;
  for (const [fixture, destination] of [
    ['booking-summary.ts.txt', `${product}/${part}/direction.component.ts`],
    ['booking-summary.ts.txt', `${product}/sketches/${sketch}/a/direction.component.ts`],
    ['colors.ts.txt', `${product}/foundations/colors/direction.component.ts`],
    ['services.ts.txt', `${product}/sample-data/services.ts`],
    ['shapes.ts.txt', `${product}/sample-data/shapes.ts`],
  ] as const) {
    const file = join(designRoot, destination);
    mkdirSync(dirname(file), { recursive: true });
    copyFileSync(new URL(`./__fixtures__/radwerk-12/${fixture}`, import.meta.url), file);
  }
  for (const [destination, contents] of [
    ['config.json', { products: { [product]: { base: '@ethlete/components' } } }],
    [`${product}/merged.json`, { [part]: { variant: 'a' }, 'foundations/colors': { variant: 'a' } }],
    [
      `${product}/sample-data/parts.json`,
      { [part]: { services: { shape: 'Service', records: 'services', list: true } } },
    ],
    [
      sketchFile,
      {
        target: part,
        status: 'in progress',
        rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
        variantInfo: { a: { round: 'r1', description: 'x', cost: 'y' } },
        change: { part, notes: [], containers: [] },
      },
    ],
  ] as const)
    writeFileSync(join(designRoot, destination), JSON.stringify(contents));

  assert.equal(runningStudioOf(designRoot), null);
  const cli = fileURLToPath(new URL('../agent/sketch-agent.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [cli, 'ready', '--product', product, '--sketch', sketch], {
    cwd: project,
    env: { ...process.env, STUDIO_V2_CONFIG_DIR: join(project, 'studio-config'), STUDIO_V2_SDK: '' },
    encoding: 'utf8',
    timeout: 150_000,
  });

  assert.ifError(result.error);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /hat etAutoSurface, malt aber den Hintergrund der Eltern-Fläche/u);
  assert.equal(JSON.parse(readFileSync(join(designRoot, sketchFile), 'utf8')).status, 'in progress');
  assert.equal(runningStudioOf(designRoot), null);
});
