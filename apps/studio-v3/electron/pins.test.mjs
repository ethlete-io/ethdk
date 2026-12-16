import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { frameAt, pinsOnCanvasOf, roundsLayoutOf } from '../src/app/figma-layout.ts';
import { directionRoundOf } from './directions.mjs';

const roundOf = (file, number) => {
  const round = directionRoundOf(readFileSync(new URL(`./fixtures/${file}`, import.meta.url), 'utf8'), number);

  return {
    number,
    note: round.note,
    title: 'Richtung',
    plural: 'Richtungen',
    replies: round.replies,
    options: round.directions.map((direction) => ({
      ...direction,
      direction,
      palette: null,
      typography: null,
      spacing: null,
      icons: null,
    })),
  };
};

const round1 = roundOf('round-1.json', 1);
const round2 = roundOf('round-2.json', 2);
const before = roundsLayoutOf({ rounds: [round1], current: null, expanded: new Set() });
const after = roundsLayoutOf({ rounds: [round1, round2], current: null, expanded: new Set() });
const afterOpen = roundsLayoutOf({ rounds: [round1, round2], current: null, expanded: new Set([1]) });

const hit = frameAt(before, { x: 300, y: before.frames[0].y + 180 });
const pin = {
  id: 'c1',
  step: 'richtung',
  round: hit.frame.round,
  option: hit.frame.optionId,
  x: hit.x,
  y: hit.y,
  text: 'Die Überschrift wirkt zu schwer.',
};

test('a pin placed on a frame sits on that frame', () => {
  assert.equal(hit.frame.id, 'r1-a');
  assert.deepEqual(pinsOnCanvasOf(before, { pins: [pin], step: 'richtung' }), [
    { id: 'c1', number: 1, x: 300, y: before.frames[0].y + 180, text: pin.text },
  ]);
});

test('a new round does not take over the pin at the same canvas spot', () => {
  const placed = pinsOnCanvasOf(after, { pins: [pin], step: 'richtung' });
  const newRound = after.frames.filter((frame) => frame.round === 2);

  for (const spot of placed) {
    assert.ok(
      !newRound.some((frame) => frameAt({ ...after, frames: [frame] }, spot)),
      `pin ${spot.id} sits on a frame of round 2`,
    );
  }
  assert.deepEqual(placed, [], 'round 1 is collapsed, so its pin is not shown');
});

test('the pin moves with its frame when the older round is opened again', () => {
  const frame = afterOpen.frames.find((candidate) => candidate.id === 'r1-a');
  assert.ok(frame.y > before.frames[0].y);
  assert.deepEqual(pinsOnCanvasOf(afterOpen, { pins: [pin], step: 'richtung' }), [
    { id: 'c1', number: 1, x: frame.x + pin.x, y: frame.y + pin.y, text: pin.text },
  ]);
});

test('a pin of another step is not shown', () => {
  assert.deepEqual(pinsOnCanvasOf(before, { pins: [{ ...pin, step: 'farben' }], step: 'richtung' }), []);
});
