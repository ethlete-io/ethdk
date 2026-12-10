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
  writeNote,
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

test('wait names the width still without a pick instead of a round that round refuses', (t) => {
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
      rounds: [{ key: 'r1' }],
      variantInfo: { g: { round: 'r1' }, h: { round: 'r1' } },
    }),
  );
  for (const key of ['g', 'h'])
    write(join(dir, key, 'direction.component.ts'), emptyDirectionSource(`et-variant-start-${key}`));
  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'h', width: 'phone', write }), {
    ok: true,
  });
  const note = { designRoot, product, sketch, on: { round: 'r1' }, text: 'Plakat im Hochformat', write };
  assert.deepEqual(writeNote(note), { ok: true });

  const { status, stdout, stderr } = spawnSync(process.execPath, [script, 'wait', '--once'], {
    cwd: project,
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(status, 0, stderr);
  assert.doesNotMatch(stdout, /round --product tomflix --sketch pages-start/u);
  assert.match(stdout, /^Round tomflix\/pages-start waits for the user: pick a direction for desktop in Studio/mu);
});
