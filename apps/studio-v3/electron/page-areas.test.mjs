import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { sectionToolsOf } from '../src/app/explorer-tree.ts';
import { pageAreasOf } from '../src/app/page-areas.ts';
import { markupFindingsOf } from './markup-rules.mjs';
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

test('a page without areas keeps every section in main and has no layout CSS', () => {
  const page = pageOf(plainFixture);

  assert.equal(page.layoutCss, undefined);
  assert.ok(page.sections.every((entry) => entry.area === undefined));
  assert.deepEqual(
    pageAreasOf(page.sections).map((group) => group.area),
    ['main'],
  );
});

test('the tomflix areas page has its Kopfzeile at the side, a floating pill and its own layout CSS', () => {
  const page = pageOf(areasFixture);

  assert.match(page.layoutCss, /\.area-side/);
  assert.equal(page.sections.find((entry) => entry.id === 'kopf')?.area, 'side');
  assert.deepEqual(
    pageAreasOf(page.sections).map((group) => [group.area, group.sections.map((entry) => entry.id)]),
    [
      ['side', ['kopf']],
      ['main', ['hero', 'neu-im-regal', 'serien', 'lieblingsfilme', 'filmabend', 'fuss']],
      ['floating', ['schnellwahl']],
    ],
  );
});

test('the areas come in source order, whatever order the sections name them in', () => {
  const sections = [
    section('pille', { area: 'floating' }),
    section('fuss', { area: 'bottom' }),
    section('eins'),
    section('leiste', { area: 'side' }),
    section('kopf', { area: 'top' }),
    section('pille-2', { area: 'floating' }),
  ];

  assert.deepEqual(
    pageAreasOf(sections).map((group) => [group.area, group.sections.map((entry) => entry.id)]),
    [
      ['top', ['kopf']],
      ['side', ['leiste']],
      ['main', ['eins']],
      ['bottom', ['fuss']],
      ['floating', ['pille', 'pille-2']],
    ],
  );
});

test('area and layout CSS are checked; Studio keeps no anchor or side of its own', () => {
  assert.throws(() => pageOf(pageText([section('a', { area: 'links' })])), /"area" ist eins von/);
  assert.throws(() => pageOf(pageText([section('a', { area: 'side' })])), /einen Abschnitt im Inhalt/);
  assert.throws(() => pageOf(pageText([section('a')], { layoutCss: 42 })), /"layoutCss" ist CSS als Text/);
  assert.throws(
    () => pageOf(pageText([section('a')], { layoutCss: '& { display: grid; }' })),
    /"layoutCss": CSS: ein Selektor/,
  );
  assert.throws(
    () => pageOf(pageText([section('a')], { layoutCss: '.page-areas { background: url(x.png); }' })),
    /"layoutCss": CSS: Adressen/,
  );

  const page = pageOf(
    pageText(
      [
        section('a', { area: 'side' }),
        section('b', { area: 'main' }),
        section('c', { area: 'floating', anchor: 'top-end' }),
      ],
      { side: { edge: 'end', width: '30rem' }, layoutCss: '.page-areas { display: grid; }' },
    ),
  );
  assert.equal(page.side, undefined);
  assert.equal(page.layoutCss, '.page-areas { display: grid; }');
  assert.deepEqual(
    page.sections.map((entry) => [entry.id, entry.area, entry.anchor]),
    [
      ['a', 'side', undefined],
      ['b', undefined, undefined],
      ['c', 'floating', undefined],
    ],
  );
});

test('a width media query in the layout CSS is a viewport finding like in a section', () => {
  const page = pageOf(
    pageText([section('a')], { layoutCss: '@media (max-width: 600px) { .area-side { display: none; } }' }),
  );
  const findings = markupFindingsOf({ page, parts: [], knownEtVars: new Set() });

  assert.deepEqual(
    findings.map((finding) => [finding.rule, finding.sectionName]),
    [['viewport-media', 'Seitenlayout']],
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

test('an adopted alternative keeps the section area and the page layout CSS', () => {
  const text = pageText([section('eins'), section('pille', { area: 'floating' })], {
    layoutCss: '.area-floating { order: -1; }',
  });
  const alternative = { why: 'Neu.', section: { name: 'Pille', purpose: 'Zweck.', html: '<nav>x</nav>', css: '' } };
  const next = pageOf(pageWithAlternativeOf(text, 'pille', alternative));

  assert.deepEqual(
    [next.sections[1].area, next.sections[1].html, next.layoutCss],
    ['floating', '<nav>x</nav>', '.area-floating { order: -1; }'],
  );
});
