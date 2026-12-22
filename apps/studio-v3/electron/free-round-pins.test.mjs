import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { sendDrafts, addComment } from './comments.mjs';
import { newestRoundIn } from './product-state.mjs';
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
  const sent = { ...pin, round: 1, afterRound: 0, afterPageRound: 1 };
  const step = { step: 'startseite' };

  assert.equal(openPinsOf([sent], { ...step, rounds: [{ kind: null, targetId: null, number: 1 }] }).length, 1);
  assert.equal(openPinsOf([sent], { ...step, rounds: [{ kind: null, targetId: null, number: 2 }] }).length, 0);
});

for (const [sectionId, adopted] of [
  ['regal', 1],
  ['kalender', 3],
]) {
  test(`a comment on ${sectionId} of the picked page is answered by the next whole-page round or section round, not by an older one`, async (t) => {
    const folder = await mkdtemp(join(tmpdir(), 'studio-page-pin-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    const { id } = await addComment(folder, { ...pin, round: null, optionName: 'Seite', sectionId });
    const pageRounds = Array.from({ length: adopted }, (_, index) => ({ number: index + 1 }));
    const state = { layoutRounds: pageRounds, sectionRounds: [], partRounds: [], settled: [] };
    const [sent] = await sendDrafts(folder, [id], {
      newestRoundOf: (step, target) => newestRoundIn(state, step, target),
    });
    const before = pageRounds.map(({ number }) => ({ kind: null, targetId: null, number }));
    const openAfter = (...rounds) => openPinsOf([sent], { step: 'startseite', rounds: [...before, ...rounds] }).length;

    assert.equal(openAfter(), 1);
    assert.equal(openAfter({ kind: 'section', targetId: 'andere', number: 9 }), 1);
    assert.equal(openAfter({ kind: null, targetId: null, number: adopted + 1 }), 0);
    assert.equal(openAfter({ kind: 'section', targetId: sectionId, number: 1 }), 0);
  });
}
