import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  designRootOf,
  partHashOf,
  readJson,
  sketchDirOf,
  startRound,
  writeFileMaking,
  writeNote,
  writePartNote,
} from '../server/sketch-actions.mts';
import { sketchProgress } from '../server/sketch-progress.mts';
import { DIRECTION_ENTRY } from '../server/sketch-store.mts';

process.env.STUDIO_V2_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'studio-more-directions-config-'));

const fixture = new URL('../e2e/fixture-project/', import.meta.url);
const script = fileURLToPath(new URL('./sketch-agent.mjs', import.meta.url));
const product = 'tomflix';
const part = 'foundations/colors';
const sketch = 'foundations-colors';

function colorsProject(t) {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-more-directions-')));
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
  assert.deepEqual(writePartNote({ designRoot, product, part, text: 'dunkler', write: writeFileMaking }), { ok: true });
  return { project, designRoot, sketchFile: join(sketchDirOf(designRoot, product, sketch), 'sketch.json') };
}

function succeeds(project, ...args) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: project, encoding: 'utf8', timeout: 30000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

function workedOutWithMoreVariantsNote(t) {
  const setup = colorsProject(t);
  succeeds(setup.project, 'edit', '--product', product, '--part', part);
  writeFileSync(setup.sketchFile, JSON.stringify({ ...readJson(setup.sketchFile), status: 'ready' }));
  assert.deepEqual(
    writeNote({
      designRoot: setup.designRoot,
      product,
      sketch,
      on: { direction: 'a' },
      text: 'finde ich unschön so mit dem dunkel blau. bitte mehr varianten',
      write: writeFileMaking,
    }),
    { ok: true },
  );
  return setup;
}

test('edit --way directions draws three directions even for a base-case part no other part uses', (t) => {
  const { project, sketchFile } = colorsProject(t);

  const output = succeeds(project, 'edit', '--product', product, '--part', part, '--way', 'directions');

  assert.equal(readJson(sketchFile).mode, 'three-directions');
  assert.match(output, /Next: draw a, b, c /u);
});

test('edit --way directions draws three directions without an open part note', (t) => {
  const { project, designRoot, sketchFile } = colorsProject(t);
  for (const name of readdirSync(join(designRoot, product, 'comments')))
    rmSync(join(designRoot, product, 'comments', name));

  const output = succeeds(project, 'edit', '--product', product, '--part', part, '--way', 'directions');

  assert.equal(readJson(sketchFile).mode, 'three-directions');
  assert.ok(existsSync(join(sketchFile, '..', 'c', DIRECTION_ENTRY)));
  assert.match(output, /Next: draw a, b, c /u);
});

test('a more-variants note alone on a worked-out change names no round until the user clicks Neue Runde', (t) => {
  const { project } = workedOutWithMoreVariantsNote(t);

  const open = succeeds(project, 'open', '--product', product);

  assert.doesNotMatch(open, / round --product /u);
  assert.match(open, new RegExp(`Notes on ${product}/${sketch} collected`, 'u'));
});

test("the click's round request with a more-variants note names round --directions, which widens r2", (t) => {
  const { project, designRoot, sketchFile } = workedOutWithMoreVariantsNote(t);
  assert.deepEqual(startRound({ designRoot, product, sketch, write: writeFileMaking }), { ok: true });

  assert.match(
    succeeds(project, 'open', '--product', product),
    new RegExp(`first run node \\S+ round --product ${product} --sketch ${sketch} --directions: it widens r2`, 'u'),
  );
  const output = succeeds(project, 'round', '--product', product, '--sketch', sketch, '--directions');

  assert.match(output, /Round r2: b from a, c from a, d from a\n/u);
  const json = readJson(sketchFile);
  assert.equal(json.mode, 'three-directions');
  assert.equal(json.direction, undefined);
  assert.ok(json.roundRequest);
});

test('round --directions turns the noted direction into b, c, d for the user to pick from', (t) => {
  const { project, sketchFile } = workedOutWithMoreVariantsNote(t);

  const output = succeeds(project, 'round', '--product', product, '--sketch', sketch, '--directions');

  assert.match(output, /Round r2: b from a, c from a, d from a\n/u);
  const json = readJson(sketchFile);
  assert.equal(json.mode, 'three-directions');
  assert.equal(json.wayOpen, undefined);
  assert.equal(json.direction, undefined);
  assert.match(
    succeeds(project, 'open', '--product', product),
    new RegExp(`Change ${product}/${sketch} mode three-directions: draw b, c, d as`, 'u'),
  );
});

test('round without --directions keeps a worked-out change in one direction', (t) => {
  const { project, sketchFile } = workedOutWithMoreVariantsNote(t);

  const output = succeeds(project, 'round', '--product', product, '--sketch', sketch);

  assert.match(output, /Round r2: b from a\n/u);
  assert.equal(readJson(sketchFile).mode, 'work-out');
});

test("wait does not wake for the agent's own edit of a part with a note", async (t) => {
  const { project } = colorsProject(t);
  succeeds(project, 'open');
  const wait = spawn(process.execPath, [script, 'wait', '--project', project, '--product', product, '--timeout', '5']);
  t.after(() => wait.kill());
  let stderr = '';
  wait.stderr.setEncoding('utf8').on('data', (data) => (stderr += data));
  while (!stderr.includes('Waiting for new round requests or notes.')) await once(wait.stderr, 'data');
  succeeds(project, 'edit', '--product', product, '--part', part);

  const [status] = await once(wait, 'close');
  assert.equal(status, 2, stderr);
});

test('edit leaves direction a an untouched copy: no "zeichnet a" until a real stroke', async (t) => {
  const { project, designRoot, sketchFile } = colorsProject(t);
  succeeds(project, 'edit', '--product', product, '--part', part);
  const sketchDir = join(sketchFile, '..');
  const entry = join(sketchDir, 'a', DIRECTION_ENTRY);
  assert.equal(readJson(sketchFile).variantInfo.a.copyHash, partHashOf(join(sketchDir, 'a')));
  const progress = sketchProgress({ designRoot, compiles: () => Promise.resolve(true) });
  progress.know(product, sketch, sketchFile);
  const stepsOf = () => progress.stateOf(product, sketch).steps;

  await progress.changed(entry);
  assert.deepEqual(stepsOf(), []);

  writeFileSync(
    entry,
    "@Component({ selector: 'et-colors', template: '<p>Dunkler</p>' })\nexport default class Colors {}\n",
  );
  await progress.changed(entry);
  assert.deepEqual(stepsOf(), ['zeichnet a']);
});
