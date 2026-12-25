import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { adoptedDirectionOf, directionRoundOf, roundNumberOf } from './directions.mjs';
import { directionStyleOf, headingFontOf } from '../src/app/direction-theme.ts';
import { FONTS } from './fonts.mjs';

const fixture = readFileSync(new URL('./fixtures/round-1.json', import.meta.url), 'utf8');

/** The direction at `index` of the fixture round as `direction.json` keeps it: without its foundations. */
const adoptedFormOf = (index) => {
  const direction = { ...directionRoundOf(fixture, 1).directions[index] };
  delete direction.foundations;

  return direction;
};

test('a real round keeps its directions, recommendation and brand name', () => {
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
  assert.deepEqual(round.directions[0].colors, { primary: '#40634b', background: '#f5f7f2', text: '#1f2a22' });
  assert.equal(round.directions[1].radius, 24);
  assert.deepEqual(round.directions[0].sample, { brand: 'Frischling' });
});

test('round file names give their number', () => {
  assert.equal(roundNumberOf('round-1.json'), 1);
  assert.equal(roundNumberOf('round-12.json'), 12);
  assert.equal(roundNumberOf('direction.json'), null);
  assert.equal(roundNumberOf('round-1.json.tmp'), null);
});

test('an adopted direction keeps its round', () => {
  const direction = adoptedFormOf(1);
  const adopted = adoptedDirectionOf(JSON.stringify({ round: 1, ...direction }));

  assert.equal(adopted.round, 1);
  assert.equal(adopted.id, 'b');
  assert.deepEqual(adopted.fonts, direction.fonts);
});

test('a direction takes every font Studio ships and is drawn in it', () => {
  const data = JSON.parse(fixture);
  for (const { family, fallback } of FONTS) {
    const [first, second] = data.directions;
    const typography = { heading: { ...first.foundations.typography.heading, font: family }, body: { font: family } };
    const direction = { ...first, foundations: { ...first.foundations, typography } };
    const round = directionRoundOf(JSON.stringify({ ...data, directions: [direction, second] }), 1);
    assert.equal(headingFontOf(round.directions[0]), `'${family}', ${fallback}`);
    assert.equal(directionStyleOf(round.directions[0])['font-family'], `'${family}', ${fallback}`);
  }
});

test('invalid rounds are refused with a readable reason', () => {
  const data = JSON.parse(fixture);
  const withDirections = (directions) => JSON.stringify({ ...data, directions });
  const withFirst = (change) => withDirections([{ ...data.directions[0], ...change }, data.directions[1]]);
  const { foundations } = data.directions[0];
  const withPart = (part, change) =>
    withFirst({ foundations: { ...foundations, [part]: { ...foundations[part], ...change } } });
  const withRadius = (md) => withPart('spacing', { radius: { ...foundations.spacing.radius, md } });

  assert.throws(() => directionRoundOf(withDirections([data.directions[0]]), 1), /zwei bis vier/);
  assert.throws(() => directionRoundOf(withDirections([data.directions[0], data.directions[0]]), 1), /eigene "id"/);
  assert.throws(() => directionRoundOf(withPart('colors', { primary: 'grün' }), 1), /foundations\.colors.*Farbe/);
  assert.throws(
    () => directionRoundOf(withPart('typography', { heading: { font: 'Comic Sans', weight: 600 } }), 1),
    /foundations\.typography.*heading/,
  );
  assert.throws(() => directionRoundOf(withRadius(-1), 1), /foundations\.spacing.*radius/);
  assert.equal(directionRoundOf(withRadius(999), 1).directions[0].radius, 999);
  assert.throws(() => directionRoundOf(withFirst({ foundations: undefined }), 1), /foundations fehlt/);
  assert.throws(() => directionRoundOf(withFirst({ sample: {} }), 1), /sample\.brand fehlt/);
  assert.throws(() => adoptedDirectionOf(JSON.stringify(adoptedFormOf(0))), /"round" fehlt/);
  assert.throws(() => directionRoundOf('{', 1), SyntaxError);
});

test('an adopted direction with the copy of the former sample page still opens, without that copy', () => {
  const direction = adoptedFormOf(0);
  const former = { ...direction.sample, headline: 'Zeile', subline: 'Satz', button: 'Los', nav: ['Eins'], cards: [] };
  const adopted = adoptedDirectionOf(JSON.stringify({ round: 1, ...direction, sample: former }));

  assert.deepEqual(adopted, { round: 1, ...direction });
});
