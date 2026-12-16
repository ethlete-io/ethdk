import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { roundsLayoutOf } from '../src/app/figma-layout.ts';
import { scaleRoundOf } from './spacing.mjs';

const LUFTIG_MEASURED_IN_APP = 730;

const spacingRound = scaleRoundOf(readFileSync(new URL('./fixtures/spacing-round-1.json', import.meta.url), 'utf8'), 1);

const optionOf = (scale) => ({
  ...scale,
  direction: null,
  palette: null,
  typography: null,
  spacing: scale,
  icons: null,
});

const layout = roundsLayoutOf({
  rounds: [
    {
      number: 1,
      note: spacingRound.note,
      title: 'Abstände',
      plural: 'Abstandsskalen',
      replies: spacingRound.replies,
      options: spacingRound.scales.map(optionOf),
    },
  ],
  current: optionOf(spacingRound.scales[1]),
  expanded: new Set(),
  heights: { 'r1-c': LUFTIG_MEASURED_IN_APP },
});

test('the Luftig frame takes the height its content measured in the app', () => {
  const luftig = layout.frames.find((frame) => frame.id === 'r1-c');

  assert.equal(luftig?.h, LUFTIG_MEASURED_IN_APP);
});

test('no frame overlaps the next one when a frame is taller than the minimum', () => {
  const byTop = [...layout.frames].sort((a, b) => a.y - b.y);
  for (let index = 1; index < byTop.length; index++) {
    const above = byTop[index - 1];
    assert.ok(byTop[index].y >= above.y + above.h, `${byTop[index].id} starts inside ${above.id}`);
  }
});

test('the canvas ends at the last frame of the newest round, with no reject tile below it', () => {
  const lastBottom = Math.max(...layout.frames.map((frame) => frame.y + frame.h));

  assert.equal('tile' in layout, false);
  assert.equal(layout.bounds.height, lastBottom);
});

const directionOf = (id) => ({
  id,
  name: `Richtung ${id}`,
  recommended: id === 'a',
  direction: null,
  palette: null,
  typography: null,
  spacing: null,
  icons: null,
});
const directionRound = (number) => ({
  number,
  note: '',
  title: 'Richtung',
  plural: 'Richtungen',
  replies: [],
  options: ['a', 'b', 'c'].map(directionOf),
});

test('after Übernehmen the step shows only the adopted result, no rounds and no round headers', () => {
  const adopted = roundsLayoutOf({
    rounds: [directionRound(1), directionRound(2)],
    current: directionOf('b'),
    adoptedUpTo: 2,
    expanded: new Set(),
  });

  assert.deepEqual(
    adopted.rows.map((row) => row.id),
    ['current'],
  );
  assert.deepEqual(
    adopted.frames.map((frame) => frame.id),
    ['current'],
  );
});

test('a round after Übernehmen shows next to Aktuell, the rounds before it stay hidden', () => {
  const continued = roundsLayoutOf({
    rounds: [directionRound(1), directionRound(2), directionRound(3)],
    current: directionOf('b'),
    adoptedUpTo: 2,
    expanded: new Set([1, 2]),
  });

  assert.deepEqual(
    continued.rows.map((row) => row.id),
    ['current', 'round-3'],
  );
  assert.equal(continued.rows[1].toggle, null);
});
