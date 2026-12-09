import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  chooseSubSketchMode,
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
const write = writeFileMaking;

/** @param {string} project */
const waitOnce = (project) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [script, 'wait', '--once'], {
    cwd: project,
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(status, 0, stderr);
  return stdout;
};

test('next round after combine with mode work-out draws one direction', (t) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-combine-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const designRoot = designRootOf(project);
  const dir = sketchDirOf(designRoot, product, sketch);
  const file = join(dir, 'sketch.json');
  const json = () => JSON.parse(readFileSync(file, 'utf8'));
  write(
    file,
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

  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'j', width: 'desktop', write }), {
    ok: true,
  });
  assert.deepEqual(pickDirection({ designRoot, product, sketch, direction: 'h', width: 'phone', write }), {
    ok: true,
  });
  assert.deepEqual(startRound({ designRoot, product, sketch, note: 'Plakat im Hochformat', write }), { ok: true });
  write(file, JSON.stringify({ ...json(), roundRequest: undefined }));
  assert.deepEqual(chooseSubSketchMode({ designRoot, product, sketch, mode: 'work-out', write }), { ok: true });

  assert.ok(
    waitOnce(project).includes(
      `Page ${product}/${sketch} mode work-out: work out only the combined direction a in ${join(dir, 'a')}, ` +
        'one page for every width with container queries; draw no other direction.',
    ),
  );

  assert.deepEqual(startRound({ designRoot, product, sketch, note: 'Mehr Luft', write }), { ok: true });
  const next = json();
  assert.deepEqual(
    Object.entries(next.variantInfo)
      .filter(([, info]) => info.round === 'r4')
      .map(([key, info]) => [key, info.from]),
    [['b', 'a']],
  );
  assert.equal(next.direction?.variant, 'b');

  const request = waitOnce(project)
    .split('\n')
    .find((line) => line.startsWith('Round request '));
  assert.ok(
    request?.includes(
      `Work out ${product}/${sketch} r4: draw only direction b, a copy of the combined a; draw no other direction.`,
    ),
    request,
  );
});
