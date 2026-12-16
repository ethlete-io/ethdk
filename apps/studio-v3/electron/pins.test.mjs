import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { frameAt, openPinsOf, pinsOnCanvasOf, roundsLayoutOf } from '../src/app/figma-layout.ts';
import { readComments } from './comments.mjs';
import { directionRoundOf } from './directions.mjs';
import { adoptedLogoOf, logoRoundOf } from './logo.mjs';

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
  sentAt: '2026-12-16T20:00:00.000Z',
  afterRound: 1,
};

test('a pin placed on a frame sits on that frame', () => {
  assert.equal(hit.frame.id, 'r1-a');
  assert.deepEqual(pinsOnCanvasOf(before, { pins: [pin] }), [
    { id: 'c1', number: 1, x: 300, y: before.frames[0].y + 180, text: pin.text, draft: false },
  ]);
});

test('a new round does not take over the pin at the same canvas spot', () => {
  const placed = pinsOnCanvasOf(after, { pins: [pin] });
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
  assert.deepEqual(pinsOnCanvasOf(afterOpen, { pins: [{ ...pin, afterRound: null }] }), [
    { id: 'c1', number: 1, x: frame.x + pin.x, y: frame.y + pin.y, text: pin.text, draft: false },
  ]);
});

test('a pin of another step is not shown', () => {
  assert.deepEqual(openPinsOf([{ ...pin, step: 'farben' }], { step: 'richtung', roundNumbers: [1] }), []);
});

test('a sent comment loses its pin once a later round of its step exists, a draft keeps it', () => {
  assert.deepEqual(openPinsOf([pin], { step: 'richtung', roundNumbers: [1] }), [pin]);
  assert.deepEqual(openPinsOf([pin], { step: 'richtung', roundNumbers: [1, 2] }), []);
  const draft = { ...pin, sentAt: null, afterRound: null };
  assert.deepEqual(openPinsOf([draft], { step: 'richtung', roundNumbers: [1, 2] }), [draft]);
});

const fixture = (file) => fileURLToPath(new URL(`./fixtures/${file}`, import.meta.url));

test('Tomflix: the comment on "Aktuell" (Grünes T) shows no pin on "Aktuell" after Bogen-T is adopted and Studio reloads', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'studio-v3-b1789-'));
  try {
    mkdirSync(join(folder, 'comments'));
    copyFileSync(fixture('b1789-comment.json'), join(folder, 'comments', '20261216-221348-437f.json'));
    const { comments } = await readComments(folder);
    const logo = adoptedLogoOf(readFileSync(fixture('b1789-logo.json'), 'utf8'));
    const round6 = logoRoundOf(readFileSync(fixture('b1789-logo-round-6.json'), 'utf8'), 6);
    const site = {
      direction: round1.options[0].direction,
      palette: null,
      typography: null,
      spacing: null,
      icons: null,
    };
    const layout = roundsLayoutOf({
      rounds: [
        {
          number: 6,
          note: round6.note,
          title: 'Logo',
          plural: 'Logos',
          replies: round6.replies,
          options: round6.logos.map((choice) => ({ ...choice, ...site })),
        },
      ],
      current: { ...logo, recommended: false, ...site },
      currentRound: logo.round,
      adoptedUpTo: 6,
      expanded: new Set(),
    });

    assert.equal(layout.frames.length, 1);
    assert.equal(layout.frames[0].optionId, comments[0].option, 'Bogen-T and Grünes T share the option id "a"');
    const open = openPinsOf(comments, { step: 'logo', roundNumbers: [1, 2, 3, 4, 5, 6] });
    assert.deepEqual(pinsOnCanvasOf(layout, { pins: open }), []);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
