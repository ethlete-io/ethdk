import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { themeExportsOf } from '../server/product-theme.mts';
import { mergeSketch, writeFileMaking } from '../server/sketch-actions.mts';
import { readDesign } from '../server/sketch-store.mts';
import { cellThemesOf } from '../src/app/theme-exports.mts';

process.env.STUDIO_V2_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'studio-b1546-config-'));
const script = fileURLToPath(new URL('./sketch-agent.mjs', import.meta.url));
const fixture = fileURLToPath(
  new URL('../../../libs/studio/src/lib/design/__fixtures__/b1543-saitenatelier/.ethlete/design', import.meta.url),
);

const userSource = (name, template) => `import { Component } from '@angular/core';

@Component({ selector: 'et-saitenatelier-${name}-board', template: \`${template}\`, styles: \`.card { padding: 1rem; }\` })
export default class DirectionComponent {}
`;

const seed = (t) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-b1546-')));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  const designRoot = join(project, '.ethlete', 'design');
  cpSync(fixture, designRoot, { recursive: true });
  const product = join(designRoot, 'saitenatelier');
  const users = {
    'components/visit-info': '<section class="visit" etProvideSurface="card">Besuch</section>',
    'components/map-consent': `<div class="map card" [etProvideSurface]="'raised'">Karte</div>`,
    'pages/start': '<main class="et-surface--page"><p class="card">Kein Thema</p></main>',
  };
  const merged = JSON.parse(readFileSync(join(product, 'merged.json'), 'utf8'));
  for (const [part, template] of Object.entries(users)) {
    mkdirSync(join(product, part), { recursive: true });
    writeFileSync(join(product, part, 'direction.component.ts'), userSource(part.split('/')[1], template));
    merged[part] = { variant: 'a', round: 'r1', decidedBy: 'user', at: '2026-12-10T14:00:00.000Z' };
  }
  writeFileSync(join(product, 'merged.json'), JSON.stringify(merged));
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: project, encoding: 'utf8' });

  return { designRoot, product, run };
};

test('surface-names renames page, card and raised with every use in one change that one merge writes', (t) => {
  const { designRoot, product, run } = seed(t);
  const unused = readFileSync(join(product, 'pages/start/direction.component.ts'), 'utf8');

  const created = run('surface-names', '--product', 'saitenatelier');
  assert.equal(created.status, 0, created.stderr);
  assert.match(created.stdout, /page -> light\n {2}card -> light-elevated\n {2}raised -> light-elevated-2\n/u);
  const dir = join(product, 'sketches', 'surface-names');
  const json = JSON.parse(readFileSync(join(dir, 'sketch.json'), 'utf8'));
  assert.equal(json.change.title, 'Flächen-Themen nach Typ und Stufe benennen');
  assert.deepEqual(
    json.change.parts.map(({ part, direction }) => [part, direction]),
    [
      ['foundations/colors', 'a'],
      ['components/visit-info', 'b'],
      ['components/map-consent', 'c'],
      ['pages/start', 'd'],
    ],
  );

  writeFileSync(join(dir, 'sketch.json'), JSON.stringify({ ...json, status: 'ready' }));
  assert.deepEqual(
    mergeSketch({
      designRoot,
      product: 'saitenatelier',
      sketch: 'surface-names',
      isRed: () => false,
      write: writeFileMaking,
    }),
    { ok: true },
  );
  const partOf = (part) => readFileSync(join(product, part, 'direction.component.ts'), 'utf8');
  const themes = partOf('foundations/colors');
  assert.deepEqual(
    [...themes.matchAll(/name: '([\w-]+)',\n\s+type: 'light'/gu)].map(([, name]) => name),
    ['light', 'light-elevated', 'light-elevated-2'],
  );
  assert.match(partOf('components/visit-info'), /etProvideSurface="light-elevated"/u);
  assert.match(partOf('components/map-consent'), /class="map card" \[etProvideSurface\]="'light-elevated-2'"/u);
  assert.match(partOf('pages/start'), /class="et-surface--light"><p class="card">/u);
  assert.notEqual(partOf('pages/start'), unused);
  assert.ok(!existsSync(dir));

  const again = run('surface-names', '--product', 'saitenatelier');
  assert.notEqual(again.status, 0);
  assert.match(again.stderr, /Every surface theme of saitenatelier is named after its type and level/u);
});

test('every direction of a surface-names change draws its users with the renamed themes of its colors direction', async (t) => {
  const { designRoot, product, run } = seed(t);
  const created = run('surface-names', '--product', 'saitenatelier');
  assert.equal(created.status, 0, created.stderr);

  const sketch = readDesign(join(designRoot, '..', '..')).sketches.find(({ id }) => id === 'surface-names');
  const visitInfo = sketch?.directions.find(({ key }) => key === 'b');
  assert.match(readFileSync(visitInfo?.entry ?? '', 'utf8'), /etProvideSurface="light-elevated"/u);
  const parts = await Promise.all((visitInfo?.themes ?? []).map((entry) => themeExportsOf(entry.split('?')[0])));
  const { surfaceThemes } = cellThemesOf({}, parts, { surface: null, color: null });
  assert.equal(surfaceThemes.find(({ name }) => name === 'light-elevated')?.background, '255 255 255');
  for (const direction of sketch?.directions ?? [])
    assert.deepEqual(
      direction.themes.map((entry) => entry.split('?')[0]),
      [join(product, 'sketches', 'surface-names', 'a', 'direction.component.ts')],
    );
});
