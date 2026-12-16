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

test('the new-round tile and the bounds stay below the measured Luftig content', () => {
  const luftig = layout.frames.find((frame) => frame.id === 'r1-c');
  const contentBottom = (luftig?.y ?? 0) + LUFTIG_MEASURED_IN_APP;

  assert.ok(layout.tile && layout.tile.y >= contentBottom);
  assert.ok(layout.bounds.height >= contentBottom);
});
