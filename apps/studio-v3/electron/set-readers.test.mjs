import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rowReadsOf } from './member-types.mjs';

const SETS = [
  { id: 'offene-stellen', fields: { ort: 'Ort' } },
  { id: 'lieferungen', fields: { menge: 'Menge' } },
];
const readsOf = (body) =>
  rowReadsOf(
    `export class Teil {\n  offene = injectStudioRows('offene-stellen');\n  lieferungen = injectStudioRows('lieferungen');\n${body}\n}\n`,
    SETS,
  );

test('a class is asked for each field its rows lack, however it reads it', () => {
  const { lacking } = readsOf(`  a = computed(() => this.offene().map((zeile) => zeile.beginn));
  b = computed(() => this.lieferungen()[0]?.['rampe']);
  c = computed(() => this.offene().map(({ dauer, ort }) => dauer + ort));`);
  assert.deepEqual(lacking, [
    { set: 'offene-stellen', field: 'beginn' },
    { set: 'lieferungen', field: 'rampe' },
    { set: 'offene-stellen', field: 'dauer' },
  ]);
});

test('rows a class adds fields to have these, and a row still has what every object has', () => {
  const { lacking, members } =
    readsOf(`  a = computed(() => this.offene().map((zeile) => ({ ...zeile, lang: zeile.ort })));
  b = computed(() => this.a().map((zeile) => zeile.lang + zeile.toString()));
  c = computed(() => this.lieferungen().length);`);
  assert.deepEqual(lacking, []);
  assert.deepEqual(members.a.fields.toSorted(), ['__set', 'lang', 'ort']);
  assert.ok(!('c' in members) && !('b' in members));
});
