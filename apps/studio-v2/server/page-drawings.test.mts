import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tomflixWithCatalog } from './__fixtures__/tomflix-catalog.mts';
import { newCaseHomeOf, pageDrawingsOf } from './page-drawings.mts';

const writePage = (designRoot: string, part: string, source: string, cases?: unknown) => {
  mkdirSync(join(designRoot, 'tomflix', part), { recursive: true });
  writeFileSync(join(designRoot, 'tomflix', part, 'direction.component.ts'), source);
  if (cases) writeFileSync(join(designRoot, 'tomflix', part, 'cases.json'), JSON.stringify(cases));
  writeFileSync(
    join(designRoot, 'tomflix', 'merged.json'),
    JSON.stringify({ 'pages/catalog': { hash: 'seed' }, [part]: { hash: 'seed', variant: 'l', decidedBy: 'user' } }),
  );
};

test('a merged legacy board lists its six drawings with phone and desktop widths', async (t) => {
  const listed = await pageDrawingsOf(tomflixWithCatalog(t), 'tomflix', 'pages/catalog');

  assert.equal(listed?.source, 'legacy-board');
  assert.deepEqual(
    listed?.drawings.map(({ id, label, width }) => [id, label, width?.name, width?.width]),
    [
      ['start-phone', 'start · phone', 'phone', 390],
      ['start-desktop', 'start · desktop', 'desktop', 1440],
      ['empty-phone', 'empty · phone', 'phone', 390],
      ['empty-desktop', 'empty · desktop', 'desktop', 1440],
      ['filter-phone', 'filter · phone', 'phone', 390],
      ['filter-desktop', 'filter · desktop', 'desktop', 1440],
    ],
  );
  assert.deepEqual(listed?.drawings[4]?.inputs, { films: 12, filter: true });
});

test('a merged page with switches lists each combination', async (t) => {
  const designRoot = tomflixWithCatalog(t);
  writePage(
    designRoot,
    'pages/home',
    `import { Component, input } from '@angular/core';

export const switches = { compact: [false, true], width: ['phone', 'desktop'] } as const;

@Component({ selector: 'et-variant-tomflix-pages-home-l', template: '<header>Kopf</header>' })
export default class HomePage {
  readonly compact = input(false);
  readonly width = input('phone');
}
`,
  );

  const listed = await pageDrawingsOf(designRoot, 'tomflix', 'pages/home');

  assert.equal(listed?.source, 'switches');
  assert.deepEqual(
    listed?.drawings.map(({ id, width }) => [id, width?.name ?? null]),
    [
      ['compact=false, width=phone', 'phone'],
      ['compact=false, width=desktop', 'desktop'],
      ['compact=true, width=phone', 'phone'],
      ['compact=true, width=desktop', 'desktop'],
    ],
  );
});

test('a merged page with a case inventory lists its cases, themed ones too', async (t) => {
  const designRoot = tomflixWithCatalog(t);
  const theme = { surface: 'dark', color: null };
  writePage(designRoot, 'pages/search', `export default class SearchPage {}\n`, [
    { id: 'empty', row: 'empty', column: 'phone', inputs: { query: '' }, interaction: 'rest', theme },
    { id: 'hits', row: 'hits', column: 'desktop', inputs: { query: 'a' }, interaction: 'rest', theme },
  ]);

  const listed = await pageDrawingsOf(designRoot, 'tomflix', 'pages/search');

  assert.equal(listed?.source, 'cases');
  assert.deepEqual(
    listed?.drawings.map(({ id, width }) => [id, width?.name]),
    [
      ['empty', 'phone'],
      ['hits', 'desktop'],
    ],
  );
});

test('a merged page without switches is one base drawing; an unmerged part is null', async (t) => {
  const designRoot = tomflixWithCatalog(t);
  writePage(designRoot, 'pages/about', `export default class AboutPage {}\n`);

  assert.deepEqual((await pageDrawingsOf(designRoot, 'tomflix', 'pages/about'))?.drawings, [
    { id: 'base', label: 'base', inputs: {}, width: null },
  ]);
  assert.equal(await pageDrawingsOf(designRoot, 'tomflix', 'pages/nowhere'), null);
});

test('a new case goes to the page switch, else the sub-part that draws it, else nowhere', () => {
  const switches = { films: ['start', 'empty'] };
  const subParts = [{ part: 'elements/film-row', cases: ['hover', 'selected'] }];

  assert.equal(newCaseHomeOf(switches, subParts, 'films'), 'page-switch');
  assert.equal(newCaseHomeOf(switches, subParts, 'hover'), 'sub-part:elements/film-row');
  assert.equal(newCaseHomeOf(switches, subParts, 'loading'), 'none');
  assert.equal(newCaseHomeOf(null, [], 'films'), 'none');
});

test('a case both the page switch and a sub-part could carry stays with the page, which owns the state', () => {
  const subParts = [{ part: 'elements/film-row', cases: ['films'] }];

  assert.equal(newCaseHomeOf({ films: ['start'] }, subParts, 'films'), 'page-switch');
});
