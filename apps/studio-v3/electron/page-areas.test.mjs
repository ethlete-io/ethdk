import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { sectionToolsOf } from '../src/app/explorer-tree.ts';
import { floatingPaddingOf, floatingReserveOf, pageAreasOf, pageGridOf } from '../src/app/page-areas.ts';
import { pageOf, pageWithAlternativeOf, pageWithMoveOf, pageWithoutSectionOf } from './page.mjs';

const areasFixture = readFileSync(new URL('./fixtures/tomflix-areas-page.json', import.meta.url), 'utf8');
const plainFixture = readFileSync(new URL('./fixtures/tomflix-start-page.json', import.meta.url), 'utf8');

const section = (id, extra = {}) => ({
  id,
  name: `Abschnitt ${id}`,
  purpose: 'Ein Zweck.',
  why: 'Ein Satz.',
  html: `<div class="${id}">${id}</div>`,
  css: '',
  ...extra,
});

const pageText = (sections, extra = {}) => JSON.stringify({ ...extra, sections, replies: ['Ruhiger'] });

test('a page without areas keeps every section in main and has no side', () => {
  const page = pageOf(plainFixture);

  assert.equal(page.side, undefined);
  assert.ok(page.sections.every((entry) => entry.area === undefined && entry.anchor === undefined));
  assert.deepEqual(
    pageAreasOf(page.sections).map((group) => group.key),
    ['main'],
  );
});

test('the tomflix areas page has its Kopfzeile at the side and a floating pill', () => {
  const page = pageOf(areasFixture);

  assert.deepEqual(page.side, { edge: 'start', width: '22rem' });
  assert.equal(page.sections.find((entry) => entry.id === 'kopf')?.area, 'side');
  assert.deepEqual(
    pageAreasOf(page.sections).map((group) => [group.key, group.sections.map((entry) => entry.id)]),
    [
      ['side', ['kopf']],
      ['main', ['hero', 'neu-im-regal', 'serien', 'lieblingsfilme', 'filmabend', 'fuss']],
      ['floating:bottom-center', ['schnellwahl']],
    ],
  );
});

test('area, anchor and side are checked', () => {
  assert.throws(() => pageOf(pageText([section('a', { area: 'links' })])), /"area" ist eins von/);
  assert.throws(
    () => pageOf(pageText([section('a'), section('b', { area: 'floating', anchor: 'mitte' })])),
    /"anchor" ist eins von/,
  );
  assert.throws(() => pageOf(pageText([section('a', { area: 'side' })])), /einen Abschnitt im Inhalt/);
  assert.throws(
    () => pageOf(pageText([section('a', { area: 'side' }), section('b')], { side: { edge: 'left' } })),
    /"side.edge"/,
  );
  assert.throws(
    () => pageOf(pageText([section('a', { area: 'side' }), section('b')], { side: { width: '30%' } })),
    /"side.width"/,
  );

  const page = pageOf(
    pageText([
      section('a', { area: 'side' }),
      section('b', { area: 'main' }),
      section('c', { area: 'floating', anchor: 'top-end' }),
    ]),
  );
  assert.deepEqual(page.side, { edge: 'start', width: '24rem' });
  assert.deepEqual(
    page.sections.map((entry) => [entry.id, entry.area, entry.anchor]),
    [
      ['a', 'side', undefined],
      ['b', undefined, undefined],
      ['c', 'floating', 'top-end'],
    ],
  );
  assert.equal(
    pageOf(pageText([section('a'), section('b', { area: 'floating' })])).sections[1].anchor,
    'bottom-center',
  );
});

test('a move stays in the section area, the tools say so', () => {
  const text = pageText([
    section('kopf', { area: 'top' }),
    section('eins'),
    section('pille', { area: 'floating' }),
    section('zwei'),
    section('fuss', { area: 'bottom' }),
  ]);
  const page = pageOf(text);

  assert.deepEqual(sectionToolsOf(page, 'kopf'), { up: false, down: false, drop: true });
  assert.deepEqual(sectionToolsOf(page, 'eins'), { up: false, down: true, drop: true });
  assert.deepEqual(sectionToolsOf(page, 'zwei'), { up: true, down: false, drop: true });
  assert.throws(() => pageWithMoveOf(text, 'kopf', 1), /kann nicht weiter/);
  assert.deepEqual(
    JSON.parse(pageWithMoveOf(text, 'eins', 1)).sections.map((entry) => entry.id),
    ['kopf', 'zwei', 'pille', 'eins', 'fuss'],
  );
});

test('the last main section stays, a side or floating one can go', () => {
  const text = pageText([section('kopf', { area: 'side' }), section('eins')]);
  const page = pageOf(text);

  assert.deepEqual(sectionToolsOf(page, 'eins'), { up: false, down: false, drop: false });
  assert.deepEqual(sectionToolsOf(page, 'kopf'), { up: false, down: false, drop: true });
  assert.throws(() => pageWithoutSectionOf(text, 'eins'), /Der letzte Abschnitt bleibt/);
  assert.deepEqual(
    JSON.parse(pageWithoutSectionOf(text, 'kopf')).sections.map((entry) => entry.id),
    ['eins'],
  );
});

test('an adopted alternative keeps the section area and anchor', () => {
  const text = pageText([section('eins'), section('pille', { area: 'floating', anchor: 'top-center' })]);
  const alternative = { why: 'Neu.', section: { name: 'Pille', purpose: 'Zweck.', html: '<nav>x</nav>', css: '' } };
  const next = pageOf(pageWithAlternativeOf(text, 'pille', alternative));

  assert.deepEqual(
    [next.sections[1].area, next.sections[1].anchor, next.sections[1].html],
    ['floating', 'top-center', '<nav>x</nav>'],
  );
});

test('the grid puts side next to main on a wide frame and between top and main on a narrow one', () => {
  const side = { edge: 'start', width: '22rem' };

  assert.equal(pageGridOf(side, false)['grid-template-areas'], '"top top" "side main" "bottom bottom"');
  assert.equal(pageGridOf(side, false)['grid-template-columns'], '22rem minmax(0, 1fr)');
  assert.equal(
    pageGridOf({ edge: 'end', width: '20rem' }, false)['grid-template-areas'],
    '"top top" "main side" "bottom bottom"',
  );
  assert.equal(pageGridOf(side, true)['grid-template-areas'], '"top" "side" "main" "bottom"');
  assert.equal(pageGridOf(null, false)['grid-template-columns'], 'minmax(0, 1fr)');
});

test('a floating group reserves its height at its own edge only', () => {
  const reserve = floatingReserveOf([
    { anchor: 'top-center', height: 33 },
    { anchor: 'top-end', height: 40 },
    { anchor: 'bottom-start', height: 20 },
  ]);

  assert.deepEqual(reserve, { top: 40, bottom: 20 });
  assert.deepEqual(floatingReserveOf([]), { top: 0, bottom: 0 });
  assert.deepEqual(floatingPaddingOf({ top: 0, bottom: 0 }), {});
  assert.equal(floatingPaddingOf(reserve)['padding-top'], 'calc(1rem + 40px + var(--space-4, 1rem))');
  assert.equal(floatingPaddingOf(reserve)['padding-bottom'], 'calc(1rem + 20px + var(--space-4, 1rem))');
});
