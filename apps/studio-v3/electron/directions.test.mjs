import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { adoptedDirectionOf, directionRoundOf, roundNumberOf } from './directions.mjs';

const fixture = readFileSync(new URL('./fixtures/round-1.json', import.meta.url), 'utf8');

test('a real round keeps its directions, recommendation and sample site', () => {
  const round = directionRoundOf(fixture, 1);

  assert.equal(round.number, 1);
  assert.equal(round.note, 'Erste Vorschläge');
  assert.deepEqual(
    round.directions.map((direction) => direction.id),
    ['a', 'b', 'c'],
  );
  assert.deepEqual(
    round.directions.map((direction) => direction.recommended),
    [true, false, false],
  );
  assert.deepEqual(round.directions[0].colors, { primary: '#4f7a5c', background: '#f5f7f2', text: '#1f2a22' });
  assert.equal(round.directions[1].radius, 24);
  assert.equal(round.directions[0].sample.brand, 'Frischling');
  assert.equal(round.directions[0].sample.cards.length, 3);
});

test('round file names give their number', () => {
  assert.equal(roundNumberOf('round-1.json'), 1);
  assert.equal(roundNumberOf('round-12.json'), 12);
  assert.equal(roundNumberOf('direction.json'), null);
  assert.equal(roundNumberOf('round-1.json.tmp'), null);
});

test('an adopted direction keeps its round', () => {
  const direction = JSON.parse(fixture).directions[1];
  const adopted = adoptedDirectionOf(JSON.stringify({ round: 1, ...direction }));

  assert.equal(adopted.round, 1);
  assert.equal(adopted.id, 'b');
  assert.deepEqual(adopted.fonts, direction.fonts);
});

test('invalid rounds are refused with a readable reason', () => {
  const data = JSON.parse(fixture);
  const withDirections = (directions) => JSON.stringify({ ...data, directions });
  const withFirst = (change) => withDirections([{ ...data.directions[0], ...change }, data.directions[1]]);

  assert.throws(() => directionRoundOf(withDirections([data.directions[0]]), 1), /zwei bis vier/);
  assert.throws(() => directionRoundOf(withDirections([data.directions[0], data.directions[0]]), 1), /eigene "id"/);
  assert.throws(
    () => directionRoundOf(withFirst({ colors: { ...data.directions[0].colors, primary: 'grün' } }), 1),
    /Farbe/,
  );
  assert.throws(
    () => directionRoundOf(withFirst({ fonts: { heading: 'Comic Sans', body: 'Inter' } }), 1),
    /fonts.heading/,
  );
  assert.throws(() => directionRoundOf(withFirst({ radius: -1 }), 1), /radius muss eine Zahl ab 0/);
  assert.equal(directionRoundOf(withFirst({ radius: 999 }), 1).directions[0].radius, 999);
  assert.throws(
    () => directionRoundOf(withFirst({ sample: { ...data.directions[0].sample, cards: [] } }), 1),
    /genau drei/,
  );
  assert.throws(() => adoptedDirectionOf(JSON.stringify(data.directions[0])), /"round" fehlt/);
  assert.throws(() => directionRoundOf('{', 1), SyntaxError);
});

test('a sample carries its navigation words from the brief, or none', () => {
  const round = directionRoundOf(fixture, 1);

  assert.deepEqual(round.directions[0].sample.nav, ['Zutaten', 'Verpackung', 'Geschichte']);
  assert.deepEqual(round.directions[1].sample.nav, []);
  assert.ok(!JSON.stringify(round).includes('Angebot'));
});

test('a direction without navigation words round-trips through the adopted file', () => {
  const round = directionRoundOf(fixture, 1);
  const direction = round.directions[1];
  const written = JSON.stringify({ round: 1, ...direction });

  assert.deepEqual(direction.sample.nav, []);
  assert.deepEqual(adoptedDirectionOf(written), { round: 1, ...direction });
});

test('a sample with one or five navigation words is refused', () => {
  const data = JSON.parse(fixture);
  const withNav = (nav) =>
    JSON.stringify({
      ...data,
      directions: [{ ...data.directions[0], sample: { ...data.directions[0].sample, nav } }, data.directions[1]],
    });

  assert.throws(() => directionRoundOf(withNav(['Eins']), 1), /zwei bis vier Wörter/);
  assert.throws(() => directionRoundOf(withNav(['a', 'b', 'c', 'd', 'e']), 1), /zwei bis vier Wörter/);
});

test('the sample site draws no icon on its navigation links', () => {
  const site = readFileSync(new URL('../src/app/direction-site.component.ts', import.meta.url), 'utf8');
  const navigation = site.slice(
    site.indexOf('etSiteSection="Navigation"'),
    site.indexOf('etSiteSection="Kopfbereich"'),
  );

  assert.match(navigation, /sample\.nav/u);
  assert.doesNotMatch(navigation, /icon|mask/iu);
});
