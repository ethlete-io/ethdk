import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { designRootOf, sketchDirOf } from '../server/sketch-actions.mts';
import { DIRECTION_ENTRY } from '../server/sketch-store.mts';

const fixture = new URL('../e2e/fixture-project/', import.meta.url);
const colorsSource = fileURLToPath(
  new URL('../server/__fixtures__/colors-typed-exports/direction.component.ts.txt', import.meta.url),
);
const script = fileURLToPath(new URL('./sketch-agent.mjs', import.meta.url));
const product = 'tomflix';

function projectWithMergedColors(t) {
  const project = mkdtempSync(join(tmpdir(), 'studio-merged-theme-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const designRoot = designRootOf(project);
  rmSync(sketchDirOf(designRoot, product, 'foundations-farben'), { recursive: true, force: true });
  const colors = join(designRoot, product, 'foundations', 'colors');
  mkdirSync(colors, { recursive: true });
  cpSync(colorsSource, join(colors, DIRECTION_ENTRY));
  writeFileSync(join(designRoot, product, 'merged.json'), JSON.stringify({ 'foundations/colors': { variant: 'a' } }));
  return { project, designRoot };
}

function run(project, ...args) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: project, encoding: 'utf8', timeout: 5000 });
  assert.ifError(result.error);
  return result;
}

test('lookup names a merged theme part and points to edit --part', (t) => {
  const { project } = projectWithMergedColors(t);

  const { status, stdout, stderr } = run(project, 'lookup', '--product', product, 'foundations/colors', 'colors');

  assert.equal(status, 0, stderr);
  for (const name of ['foundations/colors', 'colors'])
    assert.ok(
      stdout.includes(
        `${name}: merged theme part foundations/colors (from direction a): its tokens reach every cell; do not sub-sketch it; ` +
          'change it with edit --part foundations/colors',
      ),
      stdout,
    );
  assert.doesNotMatch(stdout, /missing/u);
});

test('create refuses a merged theme part, with or without --parent, and points to edit --part', (t) => {
  const { project, designRoot } = projectWithMergedColors(t);

  for (const extra of [[], ['--parent', 'pages-overview']]) {
    const args = ['create', '--product', product, '--layer', 'foundations', '--name', 'colors', ...extra];
    const { status, stderr } = run(project, ...args);

    assert.equal(status, 1, stderr);
    assert.match(
      stderr,
      /foundations\/colors is merged: change it with edit --product tomflix --part foundations\/colors/u,
    );
  }
  assert.equal(existsSync(sketchDirOf(designRoot, product, 'foundations-colors')), false);
});

test('edit --part opens a merged theme part once the stray sketch of it is deleted', (t) => {
  const { project, designRoot } = projectWithMergedColors(t);
  const stray = sketchDirOf(designRoot, product, 'foundations-colors');
  mkdirSync(join(stray, 'a'), { recursive: true });
  writeFileSync(join(stray, 'sketch.json'), JSON.stringify({ target: 'foundations/colors', status: 'in progress' }));

  const blocked = run(project, 'edit', '--product', product, '--part', 'foundations/colors');
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /foundations-colors already exists/u);

  rmSync(stray, { recursive: true, force: true });
  const edited = run(project, 'edit', '--product', product, '--part', 'foundations/colors');

  assert.equal(edited.status, 0, edited.stderr);
  assert.match(
    edited.stdout,
    /Created edit sketch tomflix\/foundations-colors for the merged part foundations\/colors/u,
  );
  assert.ok(existsSync(join(stray, 'a', DIRECTION_ENTRY)));
});
