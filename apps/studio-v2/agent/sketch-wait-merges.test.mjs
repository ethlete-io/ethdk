import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  designRootOf,
  mergeSketch,
  notesOf,
  pickDirection,
  readJson,
  sketchDirOf,
  subdirectories,
  writeFileMaking,
} from '../server/sketch-actions.mts';
import { DIRECTION_ENTRY } from '../server/sketch-store.mts';

process.env.STUDIO_V2_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'studio-wait-merges-config-'));

const fixture = new URL('../e2e/fixture-project/', import.meta.url);
const script = fileURLToPath(new URL('./sketch-agent.mjs', import.meta.url));
const product = 'tomflix';
const logoSource = readFileSync(
  new URL('./fixtures/tomflix-b1283-logo.direction.component.ts.txt', import.meta.url),
  'utf8',
);
const colorsSource = readFileSync(
  new URL('./fixtures/tomflix-b1283-colors.direction.component.ts.txt', import.meta.url),
  'utf8',
);

function run(project, ...args) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: project, encoding: 'utf8', timeout: 30000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout;
}

/** The tomflix-b1283 run before its first merge: an SDK product with nothing merged and no sketch open. */
function freshProduct(t) {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-wait-merges-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const designRoot = designRootOf(project);
  const productDir = join(designRoot, product);
  for (const name of subdirectories(productDir)) rmSync(join(productDir, name), { recursive: true });
  writeFileSync(join(productDir, 'merged.json'), '{}');
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({
      products: {
        [product]: {
          tokens: ['foundations/colors', 'foundations/tokens'],
          themes: { surface: ['dark', 'dark-elevated', 'dark-elevated-2'], color: ['accent'] },
          base: '@ethlete/components',
        },
      },
    }),
  );
  return { project, designRoot };
}

/** Draws every direction of a new foundations sketch from `source`, picks `direction` and marks it ready. */
function drawnFoundation(project, designRoot, name, source, direction) {
  run(project, 'create', '--product', product, '--layer', 'foundations', '--name', name);
  const sketch = `foundations-${name}`;
  const dir = sketchDirOf(designRoot, product, sketch);
  for (const key of ['a', 'b', 'c']) writeFileSync(join(dir, key, DIRECTION_ENTRY), source);
  const identity = { designRoot, product, sketch, write: writeFileMaking };
  assert.deepEqual(pickDirection({ ...identity, direction }), { ok: true });
  const file = join(dir, 'sketch.json');
  writeFileMaking(file, JSON.stringify({ ...readJson(file), status: 'ready' }));
  return identity;
}

function backgroundWait(t, project) {
  const child = spawn(process.execPath, [script, 'wait', '--project', project, '--product', product, '--timeout', '5']);
  t.after(() => child.kill());
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  let stdout = '';
  let stderr = '';
  let armed;
  const watching = new Promise((resolve) => (armed = resolve));
  child.stdout.on('data', (data) => (stdout += data));
  child.stderr.on('data', (data) => {
    stderr += data;
    if (stderr.includes('Waiting for new round requests or notes.\n')) armed();
  });
  const closed = new Promise((resolve) => child.once('close', (status) => resolve({ status, stdout, stderr })));
  return { watching, closed };
}

test('tomflix-b1283: the merge of the only open sketch wakes wait and names the next part to draw', async (t) => {
  const { project, designRoot } = freshProduct(t);
  const logo = drawnFoundation(project, designRoot, 'logo', logoSource, 'b');
  spawnSync(process.execPath, [script, 'wait', '--once', '--product', product], { cwd: project });

  const { watching, closed } = backgroundWait(t, project);
  await watching;
  assert.deepEqual(mergeSketch({ ...logo, isRed: () => false }), { ok: true });

  const waited = await closed;
  assert.equal(waited.status, 0, waited.stdout);
  assert.match(waited.stdout, /^Merged tomflix\/foundations-logo from direction b/mu);
  assert.match(waited.stdout, /^1\. .* create --product tomflix --layer foundations --name colors/mu);
});

test('tomflix-b1283: the colours merge wakes wait with an open change of the placeholder logo and its note', async (t) => {
  const { project, designRoot } = freshProduct(t);
  const logo = drawnFoundation(project, designRoot, 'logo', logoSource, 'b');
  assert.deepEqual(mergeSketch({ ...logo, isRed: () => false }), { ok: true });
  const colors = drawnFoundation(project, designRoot, 'colors', colorsSource, 'c');
  spawnSync(process.execPath, [script, 'wait', '--once', '--product', product], { cwd: project });

  const { watching, closed } = backgroundWait(t, project);
  await watching;
  assert.deepEqual(mergeSketch({ ...colors, isRed: () => false }), { ok: true });

  const waited = await closed;
  assert.equal(waited.status, 0, waited.stdout);
  const note =
    'Ersetze die neutralen Platzhalter durch die Farbrollen des Produkts (--studio-placeholder-background → ' +
    'Hintergrund, --studio-placeholder-text → Text, --studio-placeholder-border → Rahmen).';
  assert.ok(waited.stdout.includes(`After the colour merge in tomflix/foundations/logo: ${note}`), waited.stdout);
  const change = sketchDirOf(designRoot, product, 'foundations-logo');
  assert.ok(existsSync(change));
  assert.equal(readJson(join(change, 'sketch.json')).change.part, 'foundations/logo');
  assert.deepEqual(
    notesOf(designRoot, product)
      .filter(({ note: { text } }) => text === note)
      .map(({ note: { part } }) => part),
    ['foundations/logo'],
  );
});

test('a colours merge wakes wait while another sketch is still open', async (t) => {
  const { project, designRoot } = freshProduct(t);
  const logo = drawnFoundation(project, designRoot, 'logo', logoSource, 'b');
  assert.deepEqual(mergeSketch({ ...logo, isRed: () => false }), { ok: true });
  const colors = drawnFoundation(project, designRoot, 'colors', colorsSource, 'c');
  run(project, 'create', '--product', product, '--layer', 'foundations', '--name', 'typography');
  spawnSync(process.execPath, [script, 'wait', '--once', '--product', product], { cwd: project });

  const { watching, closed } = backgroundWait(t, project);
  await watching;
  assert.deepEqual(mergeSketch({ ...colors, isRed: () => false }), { ok: true });

  const waited = await closed;
  assert.equal(waited.status, 0, waited.stdout);
  assert.match(waited.stdout, /^After the colour merge in tomflix\/foundations\/logo: /mu);
});

test('B1283 (30): the first merge of a part no open sketch uses wakes a running wait', async (t) => {
  const { project, designRoot } = freshProduct(t);
  const logo = drawnFoundation(project, designRoot, 'logo', logoSource, 'b');
  assert.deepEqual(mergeSketch({ ...logo, isRed: () => false }), { ok: true });
  const spacing = drawnFoundation(project, designRoot, 'spacing', logoSource, 'a');
  spawnSync(process.execPath, [script, 'wait', '--once', '--product', product], { cwd: project });

  const { watching, closed } = backgroundWait(t, project);
  await watching;
  assert.deepEqual(mergeSketch({ ...spacing, isRed: () => false }), { ok: true });

  const waited = await closed;
  assert.equal(waited.status, 0, waited.stdout);
  assert.match(waited.stdout, /^Merged tomflix\/foundations-spacing from direction a/mu);
  assert.match(
    waited.stdout,
    /^Still missing in tomflix .* Next: .* create --product tomflix --layer foundations --name radius/mu,
  );
});

test('B1283 (30): the merge of a change of a merged part wakes a running wait', async (t) => {
  const { project, designRoot } = freshProduct(t);
  const logo = drawnFoundation(project, designRoot, 'logo', logoSource, 'b');
  assert.deepEqual(mergeSketch({ ...logo, isRed: () => false }), { ok: true });
  const colors = drawnFoundation(project, designRoot, 'colors', colorsSource, 'c');
  assert.deepEqual(mergeSketch({ ...colors, isRed: () => false }), { ok: true });
  run(project, 'edit', '--product', product, '--part', 'foundations/logo');
  const change = { designRoot, product, sketch: 'foundations-logo', write: writeFileMaking };
  assert.deepEqual(pickDirection({ ...change, direction: 'a' }), { ok: true });
  const file = join(sketchDirOf(designRoot, product, 'foundations-logo'), 'sketch.json');
  writeFileMaking(file, JSON.stringify({ ...readJson(file), status: 'ready' }));
  spawnSync(process.execPath, [script, 'wait', '--once', '--product', product], { cwd: project });

  const { watching, closed } = backgroundWait(t, project);
  await watching;
  assert.deepEqual(mergeSketch({ ...change, isRed: () => false }), { ok: true });

  const waited = await closed;
  assert.equal(waited.status, 0, waited.stdout);
  assert.match(waited.stdout, /^Merged tomflix\/foundations-logo/mu);
  assert.match(
    waited.stdout,
    /^Still missing in tomflix .* Next: .* create --product tomflix --layer foundations --name spacing/mu,
  );
});

test('B1283 (30b): a merge the agent decided does not wake a running wait', async (t) => {
  const { project, designRoot } = freshProduct(t);
  const logo = drawnFoundation(project, designRoot, 'logo', logoSource, 'b');
  assert.deepEqual(mergeSketch({ ...logo, isRed: () => false }), { ok: true });
  const spacing = drawnFoundation(project, designRoot, 'spacing', logoSource, 'a');
  spawnSync(process.execPath, [script, 'wait', '--once', '--product', product], { cwd: project });

  const { watching, closed } = backgroundWait(t, project);
  await watching;
  const agentDecided = (file, text) =>
    writeFileMaking(
      file,
      file.endsWith('merged.json')
        ? JSON.stringify(
            Object.fromEntries(
              Object.entries(JSON.parse(text)).map(([part, entry]) => [part, { ...entry, decidedBy: 'agent' }]),
            ),
          )
        : text,
    );
  assert.deepEqual(mergeSketch({ ...spacing, write: agentDecided, isRed: () => false }), { ok: true });

  const waited = await closed;
  assert.equal(waited.status, 2, waited.stdout);
});

test('B1283 (ci4890): a running wait survives a half-written merged.json and wakes on the complete one', async (t) => {
  const { project, designRoot } = freshProduct(t);
  const mergedFile = join(designRoot, product, 'merged.json');
  const { watching, closed } = backgroundWait(t, project);
  await watching;
  const text = JSON.stringify({
    'elements/header': { variant: 'a', round: 'r1', at: '2026-12-10T10:00:00.000Z', decidedBy: 'user' },
  });
  writeFileSync(mergedFile, text.slice(0, 20));
  await new Promise((resolve) => setTimeout(resolve, 500));
  writeFileSync(mergedFile, text);

  const waited = await closed;
  assert.equal(waited.status, 0, waited.stderr || waited.stdout);
  assert.match(waited.stdout, /^Merged tomflix\/elements-header from direction a \(r1\)$/mu);
});
