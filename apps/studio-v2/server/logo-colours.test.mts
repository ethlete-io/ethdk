import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coloursSeedOf, logoColoursOf } from './logo-colours.mts';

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
    "{ name: 'leaf', primary: { color: { default: '40 90 30'",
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
