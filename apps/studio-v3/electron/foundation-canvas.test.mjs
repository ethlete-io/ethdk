import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roundsLayoutOf } from '../src/app/canvas-layout.ts';
import { foundationCanvasOf } from '../src/app/foundation-canvas.ts';
import { logoCanvasOf } from '../src/app/logo-canvas.ts';

const colors = { primary: '#112233', background: '#ffffff', text: '#000000' };
const palette = { id: 'a', name: 'P', why: 'w', recommended: true, round: 1, colors };
const pairing = { id: 'b', name: 'T', heading: { font: 'H' }, body: { font: 'B' }, round: 1 };
const scale = { id: 'c', name: 'S', base: 4, steps: [1], radius: {}, round: 1 };
const icons = { id: 'd', name: 'I', svgKey: 'k', round: 1 };
const chat = {
  colors: palette,
  typography: pairing,
  spacing: scale,
  icons,
  iconSvgs: { k: { x: '<svg/>' }, other: { y: '<svg id="y"/>' } },
  logoSvgs: { adopted: '<svg id="logo"/>' },
  colorRounds: [
    { number: 2, note: '', replies: [], palettes: [{ ...palette, id: 'e', colors: { primary: '#abcdef' } }] },
  ],
  typographyRounds: [{ number: 2, note: '', replies: [], pairings: [{ ...pairing, id: 'e', name: 'other' }] }],
  spacingRounds: [{ number: 2, note: '', replies: [], scales: [{ ...scale, id: 'e', base: 8 }] }],
  iconRounds: [{ number: 2, note: '', replies: [], sets: [{ id: 'e', svgKey: 'other' }] }],
};
const adopted = { id: 'r', name: 'R' };
const now = {
  palette: colors,
  typography: pairing,
  spacing: scale,
  icons: { svgs: chat.iconSvgs.k },
  logo: chat.logoSvgs.adopted,
};
const pick = (option) => Object.fromEntries(Object.keys(now).map((key) => [key, option[key]]));

for (const [step, field, expected] of [
  ['farben', 'palette', { primary: '#abcdef' }],
  ['schrift', 'typography', chat.typographyRounds[0].pairings[0]],
  ['abstaende', 'spacing', chat.spacingRounds[0].scales[0]],
  ['icons', 'icons', { svgs: chat.iconSvgs.other }],
]) {
  test(`the ${step} step builds on what is adopted now; a round option overrides only its own field`, () => {
    const { current, rounds } = foundationCanvasOf(chat, { step, adopted });
    const option = pick(rounds[0].options[0]);

    assert.deepEqual(pick(current), now);
    assert.deepEqual({ ...option, [field]: now[field] }, now);
    assert.partialDeepStrictEqual(option[field], expected);
  });
}

test('the farben, schrift and abstaende steps show their own view, on the ground of the adopted palette, and their frames carry it', () => {
  for (const step of ['farben', 'schrift', 'abstaende']) {
    const canvas = foundationCanvasOf(chat, { step, adopted });
    const view = { name: step, ground: colors };

    assert.deepEqual(canvas.current.view, view);
    assert.deepEqual(canvas.rounds[0].options[0].view, view);
    const { frames } = roundsLayoutOf({ ...canvas, expanded: new Set([2]) });
    assert.deepEqual(
      frames.map((frame) => frame.view),
      [view, view],
    );
  }
});

test('the icons view names each set once with its style; before an adopt there is no Aktuell', () => {
  const set = { id: 'e', svgKey: 'other', name: 'Set', style: 'fein' };
  const rounds = [{ ...chat.iconRounds[0], sets: [set] }];
  const view = { name: 'icons', ground: colors };

  const canvas = foundationCanvasOf(
    { ...chat, icons: { ...icons, style: 'kantig' }, iconRounds: rounds },
    { step: 'icons', adopted },
  );

  assert.deepEqual(canvas.current.view, { ...view, set: { name: 'I', style: 'kantig' } });
  assert.deepEqual(canvas.rounds[0].options[0].view, { ...view, set: { name: 'Set', style: 'fein' } });
  assert.deepEqual(canvas.rounds[0].options[0].icons, { svgs: chat.iconSvgs.other });
  assert.equal(foundationCanvasOf({ ...chat, icons: null }, { step: 'icons', adopted }).current, null);
});

test('an icon set without drawings is not offered, and a round with none left is not shown', () => {
  const drawn = { id: 'e', svgKey: 'other' };
  const empty = { id: 'f', svgKey: 'empty' };
  const missing = { id: 'g', svgKey: 'missing' };
  const iconRounds = [
    { ...chat.iconRounds[0], sets: [empty, drawn] },
    { ...chat.iconRounds[0], number: 3, sets: [empty, missing] },
  ];
  const iconSvgs = { ...chat.iconSvgs, empty: {} };

  const { rounds } = foundationCanvasOf({ ...chat, iconSvgs, iconRounds }, { step: 'icons', adopted });

  assert.deepEqual(
    rounds.map((round) => [round.number, round.options.map((option) => option.id)]),
    [[2, ['e']]],
  );
});

const UNADOPTED = [
  { product: 'tischlerei', direction: { id: 'holz', name: 'Warmes Holz' } },
  { product: 'lagerleitstand', direction: { id: 'klar', name: 'Klare Kante' } },
];

for (const { product, direction } of UNADOPTED) {
  test(`${product}: "Aktuell" stands only once the step has its own adopted choice`, () => {
    const round = { number: 1, note: '', replies: [] };
    const fresh = {
      colors: null,
      typography: null,
      spacing: null,
      icons: null,
      logo: null,
      iconSvgs: {},
      logoSvgs: {},
      colorRounds: [],
      typographyRounds: [],
      spacingRounds: [],
      iconRounds: [],
      logoRounds: [{ ...round, logos: [{ id: 'a', name: product }] }],
    };
    const withColors = { ...fresh, colors: palette };
    const withType = { ...withColors, typography: pairing };
    const stepped = (chat, step) => foundationCanvasOf(chat, { step, adopted: direction });

    assert.equal(logoCanvasOf(fresh, direction).current, null);
    assert.equal(stepped(withColors, 'schrift').current, null);
    assert.equal(stepped(withType, 'abstaende').current, null);
    assert.equal(stepped(withType, 'icons').current, null);
    assert.equal(stepped(fresh, 'farben').current.id, direction.id);

    const logo = { id: 'a', name: product, round: 1 };
    assert.equal(logoCanvasOf({ ...fresh, logo }, direction).current.name, product);
    assert.equal(stepped(withType, 'schrift').current.id, pairing.id);
    assert.equal(stepped({ ...withType, spacing: scale }, 'abstaende').current.id, scale.id);
  });
}

test('the logo step draws its own view on the adopted palette; "Aktuell" has no frame before an adopt', () => {
  const view = { name: 'logo', ground: colors, drawings: { small: null, inverse: null } };
  const rounds = [{ number: 2, note: '', replies: [], logos: [{ id: 'a', name: 'L' }] }];
  const before = { ...chat, logo: null, logoSvgs: { '2:a': '<svg/>' }, logoRounds: rounds };

  const canvas = logoCanvasOf(before, adopted);

  assert.equal(canvas.current, null);
  assert.deepEqual(canvas.rounds[0].options[0].view, view);
  assert.equal(canvas.rounds[0].options[0].logo, '<svg/>');
});

test('each logo carries its own small and inverse drawing to the view, and a missing one stays null', () => {
  const logos = [
    { id: 'a', name: 'both' },
    { id: 'b', name: 'small only' },
    { id: 'c', name: 'none' },
  ];
  const logoSvgs = {
    adopted: '<main/>',
    'adopted:small': '<small/>',
    'adopted:inverse': '<inverse/>',
    '2:a': '<a/>',
    '2:a:small': '<a-small/>',
    '2:a:inverse': '<a-inverse/>',
    '2:b': '<b/>',
    '2:b:small': '<b-small/>',
    '2:c': '<c/>',
  };
  const logoRounds = [{ number: 2, note: '', replies: [], logos }];

  const logo = { id: 'a', name: 'both', round: 2 };
  const canvas = logoCanvasOf({ ...chat, logo, logoSvgs, logoRounds }, adopted);
  const { frames } = roundsLayoutOf({ ...canvas, expanded: new Set([2]) });

  assert.deepEqual(
    frames.map((frame) => [frame.logo, frame.view.drawings]),
    [
      ['<main/>', { small: '<small/>', inverse: '<inverse/>' }],
      ['<a/>', { small: '<a-small/>', inverse: '<a-inverse/>' }],
      ['<b/>', { small: '<b-small/>', inverse: null }],
      ['<c/>', { small: null, inverse: null }],
    ],
  );
});
