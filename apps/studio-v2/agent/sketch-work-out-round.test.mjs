import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  designRootOf,
  readJson,
  sketchDirOf,
  startRound,
  writeFileMaking,
  writeNote,
  writePartNote,
} from '../server/sketch-actions.mts';
import { DIRECTION_ENTRY } from '../server/sketch-store.mts';

process.env.STUDIO_V2_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'studio-work-out-round-config-'));

const fixture = new URL('../e2e/fixture-project/', import.meta.url);
const script = fileURLToPath(new URL('./sketch-agent.mjs', import.meta.url));
const product = 'tomflix';
const part = 'foundations/colors';
const sketch = 'foundations-colors';
const write = writeFileMaking;

function succeeds(project, ...args) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: project, encoding: 'utf8', timeout: 30000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

function workedOutChange(t) {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-work-out-round-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const designRoot = designRootOf(project);
  const partDir = join(designRoot, product, part);
  mkdirSync(partDir, { recursive: true });
  writeFileSync(
    join(partDir, DIRECTION_ENTRY),
    "@Component({ selector: 'et-colors', template: '<p>Farben</p>' })\nexport default class Colors {}\n",
  );
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ [part]: { variant: 'a' } }));
  assert.deepEqual(writePartNote({ designRoot, product, part, text: 'dunkler', write }), { ok: true });
  succeeds(project, 'edit', '--product', product, '--part', part);
  const sketchFile = join(sketchDirOf(designRoot, product, sketch), 'sketch.json');
  assert.equal(readJson(sketchFile).mode, 'work-out');
  return { project, designRoot, sketchFile };
}

test('a second round while one is open is refused and adds no round', (t) => {
  const { designRoot, sketchFile } = workedOutChange(t);

  assert.deepEqual(startRound({ designRoot, product, sketch, note: 'heller', write }), { ok: true });
  assert.equal(startRound({ designRoot, product, sketch, note: 'noch heller', write }).ok, false);
  assert.deepEqual(
    readJson(sketchFile).rounds.map(({ key }) => key),
    ['r1', 'r2'],
  );
});

test('a round note on a worked-out change opens its directions for a pick', (t) => {
  const { designRoot, sketchFile } = workedOutChange(t);

  assert.deepEqual(startRound({ designRoot, product, sketch, note: 'alles zu dunkel', write }), { ok: true });

  const json = readJson(sketchFile);
  assert.deepEqual(
    Object.keys(json.variantInfo).filter((key) => json.variantInfo[key].round === 'r2'),
    ['b', 'c', 'd'],
  );
  assert.equal(json.mode, 'three-directions');
});

test('open names the new round direction of a worked-out change, not a', (t) => {
  const { project, designRoot } = workedOutChange(t);
  assert.deepEqual(writeNote({ designRoot, product, sketch, on: { direction: 'a' }, text: 'kleiner', write }), {
    ok: true,
  });
  assert.deepEqual(startRound({ designRoot, product, sketch, write }), { ok: true });

  const open = succeeds(project, 'open', '--product', product);

  assert.doesNotMatch(open, /direction a in /u);
  assert.match(open, new RegExp(`direction b in \\S*${sketch}/b\\b`, 'u'));
});

test('a part note on a merged part with an open change is a note of that change', (t) => {
  const { project, designRoot } = workedOutChange(t);

  assert.deepEqual(writePartNote({ designRoot, product, part, text: 'noch runder', write }), { ok: true });

  const open = succeeds(project, 'open', '--product', product);
  assert.match(open, /noch runder/u);
  assert.doesNotMatch(open, /edit --product tomflix --part foundations\/colors/u);
});
