import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roundsLayoutOf } from '../src/app/canvas-layout.ts';
import { foundationCanvasOf } from '../src/app/foundation-canvas.ts';
import { logoCanvasOf } from '../src/app/logo-canvas.ts';

const colors = { primary: '#112233', background: '#ffffff', text: '#000000' };
const palette = { id: 'a', name: 'P', why: 'w', recommended: true, round: 1, colors };
const pairing = { id: 'b', name: 'T', heading: { font: 'H' }, body: { font: 'B' }, round: 1 };
const scale = { id: 'c', name: 'S', base: 4, steps: [1], radius: {}, round: 1 };
const icons = { id: 'd', name: 'I', svgKey: 'k', cardIcons: ['x'], round: 1 };
const chat = {
  colors: palette,
  typography: pairing,
  spacing: scale,
  icons,
  iconSvgs: { k: { x: '<svg/>' }, other: {} },
  logoSvgs: { adopted: '<svg id="logo"/>' },
  colorRounds: [
    { number: 2, note: '', replies: [], palettes: [{ ...palette, id: 'e', colors: { primary: '#abcdef' } }] },
  ],
  typographyRounds: [{ number: 2, note: '', replies: [], pairings: [{ ...pairing, id: 'e', name: 'other' }] }],
  spacingRounds: [{ number: 2, note: '', replies: [], scales: [{ ...scale, id: 'e', base: 8 }] }],
  iconRounds: [{ number: 2, note: '', replies: [], cardIcons: ['y'], sets: [{ id: 'e', svgKey: 'other' }] }],
};
const adopted = { id: 'r', name: 'R' };
const now = {
  palette: colors,
  typography: pairing,
  spacing: scale,
  icons: { svgs: chat.iconSvgs.k, cardIcons: ['x'] },
  logo: chat.logoSvgs.adopted,
};
const pick = (option) => Object.fromEntries(Object.keys(now).map((key) => [key, option[key]]));

for (const [step, field, expected] of [
  ['farben', 'palette', { primary: '#abcdef' }],
  ['schrift', 'typography', chat.typographyRounds[0].pairings[0]],
  ['abstaende', 'spacing', chat.spacingRounds[0].scales[0]],
  ['icons', 'icons', { svgs: {}, cardIcons: ['y'] }],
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
  assert.equal(foundationCanvasOf({ ...chat, icons: null }, { step: 'icons', adopted }).current, null);
});

test('the logo step draws its own view on the adopted palette; "Aktuell" has no logo before an adopt', () => {
  const view = { name: 'logo', ground: colors };
  const rounds = [{ number: 2, note: '', replies: [], logos: [{ id: 'a', name: 'L' }] }];
  const before = { ...chat, logo: null, logoSvgs: { '2:a': '<svg/>' }, logoRounds: rounds };

  const canvas = logoCanvasOf(before, adopted);

  assert.deepEqual(canvas.current.view, view);
  assert.equal(canvas.current.logo, null);
  assert.deepEqual(canvas.rounds[0].options[0].view, view);
  assert.equal(canvas.rounds[0].options[0].logo, '<svg/>');
});
