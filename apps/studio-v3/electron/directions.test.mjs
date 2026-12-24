import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { adoptedDirectionOf, directionRoundOf, roundNumberOf } from './directions.mjs';
import { directionStyleOf, headingFontOf } from '../src/app/direction-theme.ts';
import { FONTS } from './fonts.mjs';

const fixture = readFileSync(new URL('./fixtures/round-1.json', import.meta.url), 'utf8');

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
  assert.deepEqual(round.directions[0].colors, { primary: '#4f7a5c', background: '#f5f7f2', text: '#1f2a22' });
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
  const direction = JSON.parse(fixture).directions[1];
  const adopted = adoptedDirectionOf(JSON.stringify({ round: 1, ...direction }));

  assert.equal(adopted.round, 1);
  assert.equal(adopted.id, 'b');
  assert.deepEqual(adopted.fonts, direction.fonts);
});

test('a direction takes every font Studio ships and is drawn in it', () => {
  const data = JSON.parse(fixture);
  for (const { family, fallback } of FONTS) {
    const fonts = { heading: family, body: family };
    const round = directionRoundOf(
      JSON.stringify({ ...data, directions: [{ ...data.directions[0], fonts }, data.directions[1]] }),
      1,
    );
    assert.equal(headingFontOf(round.directions[0]), `'${family}', ${fallback}`);
    assert.equal(directionStyleOf(round.directions[0])['font-family'], `'${family}', ${fallback}`);
  }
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
  assert.throws(() => directionRoundOf(withFirst({ sample: {} }), 1), /sample\.brand fehlt/);
  assert.throws(() => adoptedDirectionOf(JSON.stringify(data.directions[0])), /"round" fehlt/);
  assert.throws(() => directionRoundOf('{', 1), SyntaxError);
});

test('an adopted direction with the copy of the former sample page still opens, without that copy', () => {
  const [direction] = JSON.parse(fixture).directions;
  const former = { ...direction.sample, headline: 'Zeile', subline: 'Satz', button: 'Los', nav: ['Eins'], cards: [] };
  const adopted = adoptedDirectionOf(JSON.stringify({ round: 1, ...direction, sample: former }));

  assert.deepEqual(adopted, { round: 1, ...direction });
});
