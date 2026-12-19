import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FONTS, fontFileOf, fontLicenseOf, FONTS_DIR } from './fonts.mjs';
import { laterStepOf } from './questions.mjs';
import {
  adoptedPairingOf,
  fontFilesOf,
  pairingRoundOf,
  typographyCssOf,
  typographyRoundNumberOf,
} from './typography.mjs';

const fixture = readFileSync(new URL('./fixtures/typography-round-1.json', import.meta.url), 'utf8');
const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../src/styles/fonts.css', import.meta.url), 'utf8');

test('a real font round keeps its pairings, recommendation and faces', () => {
  const round = pairingRoundOf(fixture, 1);
  const raw = JSON.parse(fixture);

  assert.equal(round.pairings.length, raw.pairings.length);
  assert.equal(round.pairings.filter((pairing) => pairing.recommended).length, 1);
  assert.deepEqual(round.pairings[0].heading, { font: 'Fraunces', fallback: 'serif', weight: 600 });
  assert.deepEqual(round.pairings[0].body, { font: 'Source Sans 3', fallback: 'sans-serif', weight: 400 });
});

test('font round file names give their number and never match another round', () => {
  assert.equal(typographyRoundNumberOf('typography-round-2.json'), 2);
  assert.equal(typographyRoundNumberOf('colors-round-1.json'), null);
  assert.equal(typographyRoundNumberOf('round-1.json'), null);
});

test('every bundled font has its file, licence, font face in the app and line in the prompt', () => {
  for (const font of FONTS) {
    assert.ok(existsSync(new URL(fontFileOf(font), FONTS_DIR)), fontFileOf(font));
    assert.ok(existsSync(new URL(fontLicenseOf(font), FONTS_DIR)), fontLicenseOf(font));
    assert.match(styles, new RegExp(`font-family: '${font.family}';[^}]*${fontFileOf(font)}`));
    assert.ok(prompt.includes(`\`${font.family}\` (${font.weights[0]}-${font.weights[1]}`), font.family);
  }
});

test('an adopted pairing becomes font faces from assets and font tokens', () => {
  const pairing = JSON.parse(fixture).pairings[0];
  const adopted = adoptedPairingOf(JSON.stringify({ round: 1, ...pairing }));
  const css = typographyCssOf(adopted);

  assert.equal(adopted.round, 1);
  assert.match(css, /url\('\.\.\/\.\.\/assets\/fonts\/fraunces-latin-wght-normal\.woff2'\)/);
  assert.match(css, /--et-font-family: 'Source Sans 3', sans-serif;/);
  assert.match(css, /--et-font-family-heading: 'Fraunces', serif;/);
  assert.match(css, /--et-font-weight-heading: 600;/);
  assert.deepEqual(fontFilesOf(adopted), [
    'fraunces-latin-wght-normal.woff2',
    'fraunces-OFL.txt',
    'source-sans-3-latin-wght-normal.woff2',
    'source-sans-3-OFL.txt',
  ]);
  assert.throws(() => adoptedPairingOf(JSON.stringify(pairing)), /"round" fehlt/);
});

test('one font for heading and body needs its file once', () => {
  const same = pairingRoundOf(fixture, 1).pairings.find((pairing) => pairing.heading.font === pairing.body.font);

  assert.deepEqual(fontFilesOf(same), ['figtree-latin-wght-normal.woff2', 'figtree-OFL.txt']);
  assert.equal(typographyCssOf(same).match(/@font-face/g).length, 1);
});

test('adopted colours move the guide to Schrift', () => {
  assert.equal(laterStepOf('farben', 'schrift'), 'schrift');
  assert.equal(laterStepOf('schrift', 'farben'), 'schrift');
});

test('invalid font rounds are refused with a readable reason', () => {
  const data = JSON.parse(fixture);
  const withPairings = (pairings) => JSON.stringify({ ...data, pairings });
  const [first, second] = data.pairings;

  assert.throws(() => pairingRoundOf(withPairings([first]), 1), /zwei bis vier/);
  assert.throws(() => pairingRoundOf(withPairings([first, first]), 1), /eigene "id"/);
  assert.throws(
    () => pairingRoundOf(withPairings([{ ...first, heading: { font: 'Comic Sans', weight: 700 } }, second]), 1),
    /heading\.font/,
  );
  assert.throws(
    () => pairingRoundOf(withPairings([{ ...first, heading: { font: 'Lora', weight: 800 } }, second]), 1),
    /heading\.weight muss für Lora/,
  );
  assert.throws(
    () => pairingRoundOf(withPairings([{ ...first, heading: { font: 'Inter', weight: '700' } }, second]), 1),
    /heading\.weight/,
  );
});

test('a heading weight anywhere in the font range passes, also light, black or between hundreds', () => {
  const data = JSON.parse(fixture);
  const [first, second] = data.pairings;
  for (const weight of [100, 650, 900]) {
    const round = pairingRoundOf(
      JSON.stringify({ ...data, pairings: [{ ...first, heading: { font: 'Inter', weight } }, second] }),
      1,
    );
    assert.equal(round.pairings[0].heading.weight, weight);
  }
});
