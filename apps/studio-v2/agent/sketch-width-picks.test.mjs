import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  designRootOf,
  emptyDirectionSource,
  pickDirection,
  sketchDirOf,
  startRound,
  writeFileMaking,
} from '../server/sketch-actions.mts';

const fixture = new URL('../e2e/fixture-project/', import.meta.url);
const script = fileURLToPath(new URL('./sketch-agent.mjs', import.meta.url));
const product = 'tomflix';
const sketch = 'pages-start';

test('wait asks for one direction that takes each width from its pick', (t) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-width-picks-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const designRoot = designRootOf(project);
  const dir = sketchDirOf(designRoot, product, sketch);
  const write = writeFileMaking;
  write(
    join(dir, 'sketch.json'),
    JSON.stringify({
      target: 'pages/start',
      status: 'in progress',
      brief: 'Die Startseite',
      rounds: [{ key: 'r1' }, { key: 'r2' }],
      variantInfo: { g: { round: 'r1' }, h: { round: 'r1' }, j: { round: 'r2', from: 'g' } },
    }),
  );
  for (const key of ['g', 'h', 'j'])
    write(join(dir, key, 'direction.component.ts'), emptyDirectionSource(`et-variant-start-${key}`));

  for (const [direction, width] of [
    ['j', 'desktop'],
    ['h', 'phone'],
  ])
    assert.deepEqual(pickDirection({ designRoot, product, sketch, direction, width, write }), { ok: true });
  assert.deepEqual(startRound({ designRoot, product, sketch, note: 'Plakat im Hochformat', write }), { ok: true });

  const { status, stdout, stderr } = spawnSync(process.execPath, [script, 'wait', '--once'], {
    cwd: project,
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(status, 0, stderr);
  const request = stdout.split('\n').find((line) => line.startsWith('Round request '));
  assert.ok(
    request?.includes(
      `Combine ${product}/${sketch} r3: make direction a from the user's picks per width, ` +
        `phone from h (${join(dir, 'h')}), desktop from j (${join(dir, 'j')}); a starts as a copy of j. ` +
        'Keep one page: draw a for every width with container queries, and follow the notes.',
    ),
    request,
  );
});
