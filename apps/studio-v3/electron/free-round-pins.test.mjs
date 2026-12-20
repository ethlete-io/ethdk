import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openPinsOf, pageLayoutOf, pinsOnCanvasOf } from '../src/app/canvas-layout.ts';

const option = (id) => ({
  id,
  name: id,
  page: { sections: [{ id: 'kopfzeile' }], replies: [] },
});

const layout = pageLayoutOf({
  option: option('page'),
  rounds: [{ kind: null, targetId: null, number: 1, options: [option('stoebern')] }],
  expanded: new Set([1]),
});
const pin = {
  id: 'c1',
  step: 'startseite',
  round: 1,
  option: 'stoebern',
  device: 'desktop',
  sectionId: 'kopfzeile',
  sectionY: 63,
  x: 480,
  y: 64,
  text: 'lass den gradient sich auch in den header erstrecken',
  sentAt: '2026-12-20T20:41:55.402Z',
  afterRound: 0,
};

test('a pin on a section of a free-page round frame follows that section on the frame', () => {
  const frame = layout.frames.find((candidate) => candidate.round === 1 && candidate.optionId === 'stoebern');
  const [placed] = pinsOnCanvasOf(layout, { pins: [pin], sectionTops: { [frame.id]: { kopfzeile: 10 } } });

  assert.ok(placed);
  assert.equal(placed.x, frame.x + 480);
  assert.equal(placed.y, frame.y + 73);
});

test('a pin on a free-page round frame is answered by a later step round', () => {
  const sent = { ...pin, round: 1, afterRound: 1 };
  const step = { step: 'startseite' };

  assert.equal(openPinsOf([sent], { ...step, rounds: [{ kind: null, targetId: null, number: 1 }] }).length, 1);
  assert.equal(openPinsOf([sent], { ...step, rounds: [{ kind: null, targetId: null, number: 2 }] }).length, 0);
});
