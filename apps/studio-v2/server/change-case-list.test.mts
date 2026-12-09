import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeCaseListOf } from '../src/app/change/change-case-list.mts';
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
