import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { designRootOf, emptyDirectionSource, sketchDirOf, writeFileMaking } from './sketch-actions.mts';
import { DIRECTION_ENTRY, readDesign } from './sketch-store.mts';

const fixture = fileURLToPath(new URL('../e2e/fixture-project/', import.meta.url));
const product = 'tomflix';

const projectWith = (context: { after: (fn: () => void) => void }, sketch: string, json: object) => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'studio-v2-sketch-widths-')));
  context.after(() => rmSync(project, { recursive: true, force: true }));
  cpSync(fixture, project, { recursive: true });
  const designRoot = designRootOf(project);
  const dir = sketchDirOf(designRoot, product, sketch);
  writeFileMaking(join(dir, 'sketch.json'), JSON.stringify(json));
  writeFileMaking(join(dir, 'a', 'direction.component.ts'), emptyDirectionSource(`et-variant-${sketch}-a`));

  return { project, designRoot };
};

const summaryOf = (project: string, sketch: string) =>
  readDesign(project).sketches.find((entry) => entry.product === product && entry.id === sketch);

test('a page sketch and an element sketch list both widths of a product with two presets', (context) => {
  const { project, designRoot } = projectWith(context, 'pages-start', {
    target: 'pages/start',
    status: 'in progress',
    rounds: [{ key: 'r1' }],
    variantInfo: { a: { round: 'r1' } },
  });
  writeFileSync(
    join(designRoot, 'config.json'),
    JSON.stringify({
      products: {
        [product]: { presets: { tablet: { width: 768, height: 1024 }, wide: { width: 1920, height: 1080 } } },
      },
    }),
  );

  assert.deepEqual(summaryOf(project, 'pages-start')?.widths, [
    { name: 'tablet', width: 768, height: 1024 },
    { name: 'wide', width: 1920, height: 1080 },
  ]);
  assert.deepEqual(summaryOf(project, 'elements-kopfleiste')?.widths, summaryOf(project, 'pages-start')?.widths);
  assert.deepEqual(summaryOf(project, 'foundations-farben')?.widths, []);
});

test('a component sketch lists the phone and desktop widths its merged part is shown in', (context) => {
  const { project } = projectWith(context, 'components-price-list', {
    target: 'components/price-list',
    status: 'in progress',
    rounds: [{ key: 'r1' }],
    variantInfo: { a: { round: 'r1' } },
  });

  assert.deepEqual(
    summaryOf(project, 'components-price-list')?.widths.map(({ name, width }) => `${name} ${width}`),
    ['phone 390', 'desktop 1440'],
  );
});

test('a sub-sketch of a page lists the widths of the product, since its cell shows the page', (context) => {
  const { project, designRoot } = projectWith(context, 'pages-start', {
    target: 'pages/start',
    status: 'ready',
    rounds: [{ key: 'r1' }],
    variantInfo: { a: { round: 'r1' } },
  });
  const dir = sketchDirOf(designRoot, product, 'components-post-card');
  writeFileMaking(
    join(dir, 'sketch.json'),
    JSON.stringify({
      target: 'components/post-card',
      status: 'in progress',
      parent: { sketch: 'pages-start', direction: 'a' },
      rounds: [{ key: 'r1' }],
      variantInfo: { a: { round: 'r1' } },
    }),
  );
  writeFileMaking(join(dir, 'a', 'direction.component.ts'), emptyDirectionSource('et-variant-components-post-card-a'));

  assert.deepEqual(
    summaryOf(project, 'components-post-card')?.widths.map(({ width }) => width),
    summaryOf(project, 'pages-start')?.widths.map(({ width }) => width),
  );
  assert.ok((summaryOf(project, 'components-post-card')?.widths.length ?? 0) > 1);
});

test('a merged page lists the widths of the product, a merged component none', (context) => {
  const { project, designRoot } = projectWith(context, 'pages-start', {
    target: 'pages/start',
    status: 'ready',
    rounds: [{ key: 'r1' }],
    variantInfo: { a: { round: 'r1' } },
  });
  for (const part of ['pages/start', 'components/teaser'])
    writeFileMaking(join(designRoot, product, part, DIRECTION_ENTRY), emptyDirectionSource('et-merged'));
  writeFileSync(
    join(designRoot, product, 'merged.json'),
    JSON.stringify({ 'pages/start': { variant: 'a' }, 'components/teaser': { variant: 'a' } }),
  );
  const parts = readDesign(project).parts.filter((entry) => entry.product === product);

  assert.deepEqual(
    parts.find(({ part }) => part === 'pages/start')?.widths.map(({ width }) => width),
    summaryOf(project, 'pages-start')?.widths.map(({ width }) => width),
  );
  assert.ok((parts.find(({ part }) => part === 'pages/start')?.widths.length ?? 0) > 1);
  assert.deepEqual(parts.find(({ part }) => part === 'components/teaser')?.widths, []);
});

test('a change sketch lists the container width of each user, unknown as null', (context) => {
  const containers = [
    { user: 'components/film-rail', width: 320 },
    { user: 'components/film-teaser', width: null },
  ];
  const { project } = projectWith(context, 'components-film-card', {
    target: 'components/film-card',
    status: 'in progress',
    rounds: [{ key: 'r1' }],
    variantInfo: { a: { round: 'r1' } },
    change: { part: 'components/film-card', notes: [], containers },
  });

  assert.deepEqual(summaryOf(project, 'components-film-card')?.containers, containers);
});
