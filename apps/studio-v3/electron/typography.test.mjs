import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { instructionsOf } from './agent-process.mjs';
import { FONTS, fontFileOf, fontLicenseOf, FONTS_DIR } from './fonts.mjs';
import { siteStyleOf, TYPE_SCALE } from '../src/app/direction-theme.ts';
import { laterStepOf } from './questions.mjs';
import { adoptOption } from './adopt.mjs';
import {
  adoptedPairingOf,
  fontFilesOf,
  pairingRoundOf,
  typographyCssOf,
  typographyRoundNumberOf,
} from './typography.mjs';

const fixture = readFileSync(new URL('./fixtures/typography-round-1.json', import.meta.url), 'utf8');
const prompts = ['startseite', 'schrift'].map((step) => instructionsOf(true, step));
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
    for (const prompt of prompts)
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

  assert.doesNotThrow(() => pairingRoundOf(withPairings([first]), 1));
  assert.throws(() => pairingRoundOf(withPairings([]), 1), /ein bis vier/);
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

const scaleOf = (css) =>
  Object.fromEntries(
    [...css.matchAll(/(--font-size-[\w]+): ([\d.]+)rem;/gu)].map(([, name, rem]) => [name, Number(rem)]),
  );

test('the Schrift step writes a rising text size scale in rem of the 10px root, the page and the prompt use it', () => {
  const adopted = adoptedPairingOf(JSON.stringify({ round: 1, ...JSON.parse(fixture).pairings[0] }));
  const scale = scaleOf(typographyCssOf(adopted));
  const sizes = Object.values(scale);

  assert.equal(sizes.length, TYPE_SCALE.length);
  assert.equal(scale['--font-size-md'], 1.6, 'body text 16px at 1rem = 10px');
  assert.ok(
    sizes.every((size, index) => index === 0 || size > sizes[index - 1]),
    JSON.stringify(scale),
  );
  assert.ok(sizes[0] >= 1.2, 'no text below 12px');
  const style = siteStyleOf(
    {
      colors: { primary: '#3355ff', background: '#101010', text: '#f0f0f0' },
      radius: 8,
      fonts: { body: 'Inter', heading: 'Inter' },
    },
    { palette: null, typography: adopted, spacing: null },
  );
  for (const [name, rem] of Object.entries(scale)) assert.equal(style[name], `${rem}rem`, name);
  assert.equal(TYPE_SCALE.at(-1)[0], '4xl');
});

test('a fake agent run of the Schrift step: the adopted round writes the scale into typography.css', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v3-schrift-'));
  try {
    const folder = join(root, 'product');
    mkdirSync(join(folder, 'start'), { recursive: true });
    writeFileSync(join(folder, 'product.json'), JSON.stringify({ name: 'Probe' }));
    writeFileSync(join(folder, 'start', 'typography-round-1.json'), fixture);
    const id = JSON.parse(fixture).pairings[1].id;

    await adoptOption(folder, { step: 'schrift', round: 1, id });

    const css = readFileSync(join(folder, 'foundations', 'typography', 'typography.css'), 'utf8');
    assert.equal(Object.keys(scaleOf(css)).length, TYPE_SCALE.length);
    assert.match(css, /:root \{[^}]*--font-size-md: 1\.6rem;[^}]*\}/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
