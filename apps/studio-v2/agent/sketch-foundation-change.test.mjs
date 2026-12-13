import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { designRootOf, readJson, sketchDirOf, writeFileMaking } from '../server/sketch-actions.mts';
import { DIRECTION_ENTRY } from '../server/sketch-store.mts';

process.env.STUDIO_V2_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'studio-foundation-change-config-'));

const fixture = new URL('../e2e/fixture-project/', import.meta.url);
const script = fileURLToPath(new URL('./sketch-agent.mjs', import.meta.url));
const product = 'tomflix';

const run = (project, ...args) => {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: project, encoding: 'utf8', timeout: 30000 });
  assert.ifError(result.error);
  return result;
};

const mergedSpacingSource = (value) =>
  `import { Component } from '@angular/core';\n\n@Component({ selector: 'et-spacing', template: \`<p>Abstand</p>\`, styles: \`:host { display: block; --et-spacing: ${value}; }\` })\nexport default class Spacing {}\n`;

// Tom 12.12. (B1283 33 Rest): a later part with other foundation values opens a change sketch of the foundation.
test('a part direction with another --et-spacing opens a change sketch of foundations/spacing, never edits the merged one', (t) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-foundation-change-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const designRoot = designRootOf(project);

  const mergedFile = join(designRoot, product, 'foundations', 'spacing', DIRECTION_ENTRY);
  writeFileMaking(mergedFile, mergedSpacingSource('0.6rem'));
  const mergedJson = join(designRoot, product, 'merged.json');
  writeFileSync(
    mergedJson,
    JSON.stringify({
      ...JSON.parse(readFileSync(mergedJson, 'utf8')),
      'foundations/spacing': { variant: 'a', decidedBy: 'user', at: '2026-12-07T08:30:00.000Z' },
    }),
  );
  const mergedBefore = readFileSync(mergedFile, 'utf8');

  const created = run(project, 'create', '--product', product, '--layer', 'components', '--name', 'poster-card');
  assert.equal(created.status, 0, created.stderr);
  const dir = sketchDirOf(designRoot, product, 'components-poster-card');
  const entry = join(dir, 'a', DIRECTION_ENTRY);
  writeFileSync(
    entry,
    readFileSync(entry, 'utf8').replace(':host { display: block;', ':host { display: block; --et-spacing: 0.5rem;'),
  );
  assert.equal(existsSync(sketchDirOf(designRoot, product, 'foundations-spacing')), false);

  const waited = run(project, 'wait', '--once', '--product', product);
  assert.equal(waited.status, 0, waited.stderr);
  assert.match(waited.stdout, /declares other values than the merged foundations\/spacing/u);

  const change = readJson(join(sketchDirOf(designRoot, product, 'foundations-spacing'), 'sketch.json'));
  assert.equal(change.change?.part, 'foundations/spacing');
  assert.equal(readFileSync(mergedFile, 'utf8'), mergedBefore);

  const again = run(project, 'wait', '--once', '--product', product);
  assert.doesNotMatch(again.stdout, /declares other values than the merged/u);
});

const readyOf = (project, sketch) => {
  for (const direction of ['a', 'b', 'c']) {
    const described = run(
      project,
      ...['describe', '--product', product, '--sketch', sketch, '--direction', direction],
      ...['--description', 'Idee', '--cost', 'wenig'],
    );
    assert.equal(described.status, 0, described.stderr);
  }
  return run(project, 'ready', '--product', product, '--sketch', sketch);
};

for (const [label, spacing] of [
  ['names', '0.5rem'],
  ['does not name', null],
]) {
  test(`ready ${label} the foundation change sketch that wait opens`, (t) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-foundation-change-ready-')));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const designRoot = designRootOf(project);
    writeFileMaking(
      join(designRoot, product, 'foundations', 'spacing', DIRECTION_ENTRY),
      mergedSpacingSource('0.6rem'),
    );
    const mergedJson = join(designRoot, product, 'merged.json');
    writeFileSync(
      mergedJson,
      JSON.stringify({
        ...JSON.parse(readFileSync(mergedJson, 'utf8')),
        'foundations/spacing': { variant: 'a', decidedBy: 'user', at: '2026-12-07T08:30:00.000Z' },
      }),
    );
    const created = run(project, 'create', '--product', product, '--layer', 'components', '--name', 'poster-card');
    assert.equal(created.status, 0, created.stderr);
    const entry = join(sketchDirOf(designRoot, product, 'components-poster-card'), 'a', DIRECTION_ENTRY);
    if (spacing)
      writeFileSync(
        entry,
        readFileSync(entry, 'utf8').replace(
          ':host { display: block;',
          `:host { display: block; --et-spacing: ${spacing};`,
        ),
      );

    const ready = readyOf(project, 'components-poster-card');

    if (spacing) {
      assert.equal(ready.status, 0, ready.stderr);
      assert.match(ready.stdout, /Hinweis: .*wait öffnet sie auch/u);
    } else {
      assert.equal(ready.status, 0, ready.stderr);
      assert.doesNotMatch(ready.stdout + ready.stderr, /öffnet wait/u);
    }
  });
}
