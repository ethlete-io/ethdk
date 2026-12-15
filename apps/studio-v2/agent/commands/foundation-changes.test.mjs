import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { designRootOf, readJson, sketchDirOf, writeFileMaking } from '../../server/sketch-actions.mts';
import { DIRECTION_ENTRY, readDesign } from '../../server/sketch-store.mts';

process.env.STUDIO_V2_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'studio-foundation-changes-config-'));

describe('a direction that changes a merged foundation', () => {
  const fixture = new URL('../../e2e/fixture-project/', import.meta.url);
  const script = fileURLToPath(new URL('../sketch-agent.mjs', import.meta.url));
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
    const sketchJson = join(dir, 'sketch.json');
    writeFileSync(
      sketchJson,
      JSON.stringify({ ...readJson(sketchJson), direction: { variant: 'a', decidedAt: '2026-12-07T09:00:00.000Z' } }),
    );

    const waited = run(project, 'wait', '--once', '--product', product);
    assert.equal(waited.status, 0, waited.stderr);
    assert.match(waited.stdout, /declares other values than the merged foundations\/spacing/u);

    const change = readJson(join(sketchDirOf(designRoot, product, 'foundations-spacing'), 'sketch.json'));
    assert.equal(change.change?.part, 'foundations/spacing');
    assert.equal(readFileSync(mergedFile, 'utf8'), mergedBefore);

    const again = run(project, 'wait', '--once', '--product', product);
    assert.doesNotMatch(again.stdout, /declares other values than the merged/u);
  });

  // Generalprobe hoerbar-3 (B1645): a direction nobody picked opened foundations/radius with its values.
  test('a direction nobody picked never opens a change sketch of the foundation; the picked one does', (t) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-foundation-change-unpicked-')));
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
    const dir = sketchDirOf(designRoot, product, 'components-poster-card');
    const withSpacing = (key, value) => {
      const entry = join(dir, key, DIRECTION_ENTRY);
      writeFileMaking(
        entry,
        readFileSync(join(dir, 'a', DIRECTION_ENTRY), 'utf8').replace(
          ':host { display: block;',
          `:host { display: block; --et-spacing: ${value};`,
        ),
      );
    };
    withSpacing('b', '0.5rem');
    const sketchJson = join(dir, 'sketch.json');
    const pick = (variant) =>
      writeFileSync(
        sketchJson,
        JSON.stringify({ ...readJson(sketchJson), direction: { variant, decidedAt: '2026-12-14T03:54:40.000Z' } }),
      );
    pick('a');

    const unpicked = run(project, 'wait', '--once', '--product', product);
    assert.notEqual(unpicked.status, 1, unpicked.stderr);
    assert.doesNotMatch(unpicked.stdout, /declares other values than the merged/u);
    assert.equal(existsSync(sketchDirOf(designRoot, product, 'foundations-spacing')), false);

    pick('b');
    const picked = run(project, 'wait', '--once', '--product', product);
    assert.match(
      picked.stdout,
      /declares other values than the merged foundations\/spacing \(--et-spacing 0\.6rem -> 0\.5rem \(components-poster-card\/b\)\)/u,
    );
  });

  // Generalprobe radwerk-9 (B1700): a page picked before typography was merged still declared the old font and
  // forced a change sketch of foundations/typography that was discarded unchanged.
  test('a picked direction drawn before the foundation was merged opens no change sketch; one edited after it does', (t) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-foundation-change-stale-')));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    cpSync(fixture, project, { recursive: true });
    const designRoot = designRootOf(project);
    const typography = (font) =>
      `import { Component } from '@angular/core';\n\n@Component({ selector: 'et-typography', template: '', styles: \`:host { --et-font-family: '${font}', sans-serif; }\` })\nexport default class Typography {}\n`;
    writeFileMaking(join(designRoot, product, 'foundations', 'typography', DIRECTION_ENTRY), typography('Barlow'));
    const mergedJson = join(designRoot, product, 'merged.json');
    writeFileSync(
      mergedJson,
      JSON.stringify({
        ...JSON.parse(readFileSync(mergedJson, 'utf8')),
        'foundations/typography': {
          variant: 'a',
          decidedBy: 'user',
          at: '2026-12-15T00:15:09.136Z',
          changedAt: '2026-12-15T00:15:09.136Z',
        },
      }),
    );

    const created = run(project, 'create', '--product', product, '--layer', 'components', '--name', 'poster-card');
    assert.equal(created.status, 0, created.stderr);
    const dir = sketchDirOf(designRoot, product, 'components-poster-card');
    const entry = join(dir, 'a', DIRECTION_ENTRY);
    writeFileSync(
      entry,
      readFileSync(entry, 'utf8').replace(
        ':host { display: block;',
        ":host { display: block; --et-font-family: 'Space Grotesk', sans-serif;",
      ),
    );
    const sketchJson = join(dir, 'sketch.json');
    writeFileSync(
      sketchJson,
      JSON.stringify({ ...readJson(sketchJson), direction: { variant: 'a', decidedAt: '2026-12-15T00:02:36.253Z' } }),
    );
    const at = (iso) => utimesSync(entry, new Date(iso), new Date(iso));
    const changeSketch = sketchDirOf(designRoot, product, 'foundations-typography');

    at('2026-12-15T00:02:40.000Z');
    const stale = run(project, 'wait', '--once', '--product', product);
    assert.doesNotMatch(stale.stdout, /declares other values than the merged/u);
    assert.equal(existsSync(changeSketch), false);

    at('2026-12-15T00:16:00.000Z');
    const edited = run(project, 'wait', '--once', '--product', product);
    assert.match(edited.stdout, /declares other values than the merged foundations\/typography/u);
    assert.equal(existsSync(changeSketch), true);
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

  const posterCardProjectOf = (t, edit) => {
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
    if (edit) writeFileSync(entry, edit(readFileSync(entry, 'utf8')));

    return project;
  };
  const withSpacing = (spacing) => (source) =>
    source.replace(':host { display: block;', `:host { display: block; --et-spacing: ${spacing};`);

  for (const [label, spacing] of [
    ['names', '0.5rem'],
    ['does not name', null],
  ]) {
    test(`ready ${label} the foundation change sketch that wait opens`, (t) => {
      const project = posterCardProjectOf(
        t,
        spacing && ((source) => withSpacing(spacing)(source).replace('template: ``', 'template: `<p>Poster</p>`')),
      );

      const ready = readyOf(project, 'components-poster-card');
      assert.doesNotMatch(ready.stderr, /MODULE_TYPELESS_PACKAGE_JSON/u);

      if (spacing) {
        assert.equal(ready.status, 0, ready.stderr);
        assert.match(ready.stdout, /Hinweis: .*wait öffnet sie, sobald die Richtung gewählt ist/u);
      } else {
        assert.equal(ready.status, 0, ready.stderr);
        assert.doesNotMatch(ready.stdout + ready.stderr, /öffnet wait/u);
      }
    });
  }

  test('ready refuses an edited direction whose drawing stays invisible without waiting out each cell', (t) => {
    const project = posterCardProjectOf(t, withSpacing('0.5rem'));

    const ready = readyOf(project, 'components-poster-card');

    assert.equal(ready.status, 1, ready.stdout);
    assert.match(ready.stderr, /\(cell a phone\): the direction has no visible drawing after \d+ s/u);
  });
});

describe('users drawn in a foundation change sketch', () => {
  const fixture = fileURLToPath(
    new URL('../../../../libs/studio/src/lib/design/__fixtures__/product-a-colors/.ethlete/design', import.meta.url),
  );

  const spacingPart = (value) => `import { Component } from '@angular/core';

@Component({ selector: 'et-spacing', template: '', styles: \`:host { --et-spacing: ${value}; }\` })
export default class DirectionComponent {}
`;

  test('a foundation change sketch draws its users with the spacing of its direction, not the merged one', (t) => {
    const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-b1552-')));
    t.after(() => rmSync(project, { recursive: true, force: true }));
    const designRoot = join(project, '.ethlete', 'design');
    cpSync(fixture, designRoot, { recursive: true });
    const product = join(designRoot, 'product-a');
    const merged = JSON.parse(readFileSync(join(product, 'merged.json'), 'utf8'));
    mkdirSync(join(product, 'foundations', 'spacing'), { recursive: true });
    writeFileSync(join(product, 'foundations', 'spacing', 'direction.component.ts'), spacingPart('0.4rem'));
    merged['foundations/spacing'] = { variant: 'a', round: 'r1', decidedBy: 'user', at: '2026-12-10T14:00:00.000Z' };
    writeFileSync(join(product, 'merged.json'), JSON.stringify(merged));

    const sketchRoot = join(product, 'sketches', 'spacing-change');
    writeFileMaking(
      join(sketchRoot, 'sketch.json'),
      JSON.stringify({
        target: 'changes/spacing-change',
        status: 'in progress',
        rounds: [{ key: 'r1', title: 'Runde 1', note: '' }],
        variantInfo: { a: { round: 'r1', note: '' } },
        mode: 'work-out',
        change: {
          part: 'changes/spacing-change',
          title: 'Abstand',
          notes: [],
          parts: [{ part: 'foundations/spacing', direction: 'a' }],
        },
      }),
    );
    writeFileMaking(join(sketchRoot, 'a', 'direction.component.ts'), spacingPart('0.6rem'));

    const sketch = readDesign(project).sketches.find(({ id }) => id === 'spacing-change');
    assert.ok(sketch?.directions.length);
    for (const direction of sketch.directions) assert.equal(direction.scale['--et-spacing'], '0.6rem');
  });
});
