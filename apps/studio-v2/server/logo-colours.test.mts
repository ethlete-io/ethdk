import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coloursSeedOf, logoColourGuidance, logoColoursOf, rgbOf, statusAwayFrom } from './logo-colours.mts';

// Generalprobe hoerbar-3 (B1644): mark, lockup and board each declared the colours, and the note named each three times.
test('the logo colours name each colour once when the mark, the lockup and the board declare it', () => {
  const host = '--logo-background: #0e0f13; --logo-text: #f3efe6; --logo-accent: #ff7a45;';
  const colours = logoColoursOf(
    `:host { ${host} display: inline-block; }\n:host { ${host} font-family: 'Manrope'; }\n:host { ${host} display: block; }`,
  );

  assert.deepEqual(
    colours.map(({ name, value }) => `--logo-${name} ${value}`),
    ['--logo-background #0e0f13', '--logo-text #f3efe6', '--logo-accent #ff7a45'],
  );
});

test('the colours seed starts from the logo colours and derives the other roles', () => {
  const colours = logoColoursOf(
    ':host { --logo-background: #10241a; --logo-text: #f2f5ee; --logo-accent: #6fbf4a; --logo-leaf: rgb(40 90 30); }',
  );
  const seed = coloursSeedOf('et-variant-farn-foundations-colors-a', colours);

  assert.deepEqual(
    colours.map(({ name, rgb }) => [name, rgb?.join(' ')]),
    [
      ['background', '16 36 26'],
      ['text', '242 245 238'],
      ['accent', '111 191 74'],
      ['leaf', '40 90 30'],
    ],
  );
  for (const part of [
    "{ name: 'dark', type: 'dark', elevation: 0, isDefault: true, background: '16 36 26', color: '242 245 238'",
    "name: 'dark-elevated', type: 'dark', elevation: 1",
    "{ name: 'brand', isDefault: true, primary: { color: { default: '111 191 74'",
    "{ name: 'brand-secondary', primary: { color: { default: '40 90 30'",
    "{ name: 'error', type: 'error'",
  ])
    assert.ok(seed.includes(part), part);
});

test('the colours seed puts the text colour with the higher contrast on each theme colour', () => {
  const brandOf = (accent: string) =>
    coloursSeedOf('et-seed', logoColoursOf(`:host { --logo-background: #0b1020; --logo-accent: ${accent}; }`))
      .split('\n')
      .find((line) => line.includes("name: 'brand'"));

  assert.match(brandOf('#e5384f') ?? '', /onColor: \{ default: '0 0 0' \}/u);
  assert.match(brandOf('#1b3f80') ?? '', /onColor: \{ default: '255 255 255' \}/u);
});

const themeRgbOf = (seed: string, name: string) => {
  const line = seed.split('\n').find((item) => item.includes(`{ name: '${name}'`));
  const channels = /color: \{ default: '(\d+) (\d+) (\d+)'/u
    .exec(line ?? '')
    ?.slice(1, 4)
    .map(Number);

  return channels?.length === 3 ? channels : null;
};

test('a red logo does not get a red error theme', () => {
  const seed = coloursSeedOf(
    'et-seed',
    logoColoursOf(
      ':host { --logo-background: #fbf8ef; --logo-text: #1d2b20; --logo-accent: #d63a48; --logo-flap: #b02a37; }',
    ),
  );
  const error = themeRgbOf(seed, 'error');

  assert.ok(error);
  assert.notDeepEqual(error, [214, 58, 72]);
  assert.ok(seed.includes("name: 'brand-secondary'"));
  assert.ok(!seed.includes('flap'));
  assert.deepEqual(statusAwayFrom([46, 160, 96], [[214, 58, 72]]), [46, 160, 96]);
});

// A mark declared only on the drawing's :host renders black alone on the board (B1283 (25)).
test('the logo guidance puts the colours on the exported mark, not the drawing', () => {
  assert.match(logoColourGuidance, /:host of the exported mark/u);
  assert.match(logoColourGuidance, /not of the drawing/u);
});
