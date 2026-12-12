import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeCaseListOf, onePerState } from '../src/app/change/change-case-list.mts';
import { switchLabelOf } from '../src/app/switch-failures.mts';
import { SAMPLE_LABELS, sampleCaseLabelOf } from '../src/app/axis-rows.mts';
import { tomflixWithCatalog } from './__fixtures__/tomflix-catalog.mts';
import { pageDrawingsOf } from './page-drawings.mts';

test('a page change with six drawings compares six cases with their inputs and widths', async (t) => {
  const listed = await pageDrawingsOf(tomflixWithCatalog(t), 'tomflix', 'pages/catalog');
  assert.ok(listed);

  const cases = changeCaseListOf([{}], listed);

  assert.equal(cases.length, 6);
  assert.deepEqual(
    cases.map(({ key, values, width }) => [key, values, width]),
    listed.drawings.map(({ id, inputs, width }) => [id, inputs, width?.width ?? null]),
  );
  assert.ok(cases.every(({ label }) => label !== 'Grundfall'));
  assert.deepEqual(
    cases.map(({ label }) => label),
    cases.map(({ width }) => `${width}px`),
  );
});

test('a part change without a case inventory compares each switch combination', () => {
  const cases = changeCaseListOf([{ open: true }, { open: false }], {
    source: 'switches',
    drawings: [{ id: 'open=true', label: 'open=true', inputs: { open: true }, width: null }],
  });

  assert.deepEqual(
    cases.map(({ label, values }) => [label, values]),
    [
      ['open=true', { open: true }],
      ['open=false', { open: false }],
    ],
  );
  assert.deepEqual(
    changeCaseListOf([{}], null).map(({ label }) => label),
    ['Grundfall'],
  );
});

test('a part change whose users draw it in containers compares one case per combination, at each container width', () => {
  const cases = changeCaseListOf([{}], null, [320, 960, 320]);

  assert.deepEqual(
    cases.map(({ group, label, width }) => [group, label, width]),
    [
      ['Grundfall', '320px', 320],
      ['Grundfall', '960px', 960],
    ],
  );
});

// Tom 10.12.: a change shows one case per state on one target, not one per link (B1453).
test('a change compares each interaction state once, on the first target that has it', () => {
  const interactions = [
    { state: 'focus-visible', path: [0, 1], label: 'a "Telefon"' },
    { state: 'focus-visible', path: [0, 2], label: 'a "WhatsApp"' },
    { state: 'active', path: [0, 1], label: 'a "Telefon"' },
    { state: 'active', path: [1, 0], label: 'a "Start"' },
  ];

  assert.deepEqual(
    onePerState(interactions).map(({ state, label }) => [state, label]),
    [
      ['focus-visible', 'a "Telefon"'],
      ['active', 'a "Telefon"'],
    ],
  );
});

test('a foundation change compares its board once, without the container widths of its users', () => {
  const cases = changeCaseListOf([{}], null, [390, 1440], 'foundations/icons');

  assert.deepEqual(
    cases.map(({ key, width }) => [key, width]),
    [['Grundfall', null]],
  );
});

test('a record switch value reads by its title field, else its record name, and stays distinct', () => {
  const first = { title: '1917' };
  const second = { title: '1917' };
  const named = { name: 'Dune' };
  const untitled = { id: 3 };
  SAMPLE_LABELS.set(first, 'title0');
  SAMPLE_LABELS.set(second, 'title1');
  SAMPLE_LABELS.set(named, 'title2');
  SAMPLE_LABELS.set(untitled, 'title3');

  const cases = changeCaseListOf(
    [{ film: first }, { film: second }, { film: named }, { film: untitled }, { film: { id: 4 } }],
    null,
    [],
    null,
    (values) => switchLabelOf(values, sampleCaseLabelOf),
  );

  assert.deepEqual(
    cases.map(({ label }) => label),
    ['film=1917', 'film=1917 (2)', 'film=Dune', 'film=title3', 'film=…'],
  );
  assert.equal(new Set(cases.map(({ key }) => key)).size, 5);
});

test('a record list keeps its list name', () => {
  const list = [{ title: 'a' }, { title: 'b' }];
  SAMPLE_LABELS.set(list, 'alle films');

  assert.equal(switchLabelOf({ films: list }, sampleCaseLabelOf), 'films=alle films');
});
