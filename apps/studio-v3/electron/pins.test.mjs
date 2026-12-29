import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { FIRST_LOOKS } from './fixtures/first-page-look.mjs';
import { lookOf } from './page-look.mjs';
import { fileURLToPath } from 'node:url';
import {
  frameAt,
  openPinsOf,
  pageLayoutOf,
  pinsOffCanvasOf,
  pinsOnCanvasOf,
  roundsLayoutOf,
} from '../src/app/canvas-layout.ts';
import { readComments } from './comments.mjs';
import { adoptedLogoOf, logoRoundOf } from './logo.mjs';

const roundOf = (number) => ({
  number,
  note: '',
  title: 'Startseite',
  plural: 'Varianten',
  replies: [],
  options: FIRST_LOOKS.map((foundations, index) => {
    const id = index === 0 ? 'a' : 'b';
    const { direction, foundations: look } = lookOf(foundations, { id, name: `Entwurf ${id}`, why: 'Passt.' });

    return {
      ...direction,
      direction,
      palette: look.farben.colors,
      typography: look.schrift,
      spacing: look.abstaende,
      icons: null,
    };
  }),
});
const round1 = roundOf(1);
const round2 = roundOf(2);
const before = roundsLayoutOf({ rounds: [round1], current: null, expanded: new Set() });
const after = roundsLayoutOf({ rounds: [round1, round2], current: null, expanded: new Set() });
const afterOpen = roundsLayoutOf({ rounds: [round1, round2], current: null, expanded: new Set([1]) });

const hit = frameAt(before, { x: 300, y: before.frames[0].y + 180 });
const pin = {
  id: 'c1',
  step: 'startseite',
  round: hit.frame.round,
  option: hit.frame.optionId,
  x: hit.x,
  y: hit.y,
  text: 'Die Überschrift wirkt zu schwer.',
  sentAt: '2026-12-16T20:00:00.000Z',
  afterRound: 1,
};

test('a pin placed on a frame sits on that frame', () => {
  assert.equal(hit.frame.id, 'r1:a');
  assert.deepEqual(pinsOnCanvasOf(before, { pins: [pin] }), [
    { id: 'c1', frameId: 'r1:a', number: 1, x: 300, y: before.frames[0].y + 180, text: pin.text, draft: false },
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
  const frame = afterOpen.frames.find((candidate) => candidate.id === 'r1:a');
  assert.ok(frame.y > before.frames[0].y);
  assert.deepEqual(pinsOnCanvasOf(afterOpen, { pins: [{ ...pin, afterRound: null }] }), [
    { id: 'c1', frameId: 'r1:a', number: 1, x: frame.x + pin.x, y: frame.y + pin.y, text: pin.text, draft: false },
  ]);
});

test('a pin of another step is not shown', () => {
  assert.deepEqual(openPinsOf([{ ...pin, step: 'farben' }], { step: 'startseite', roundNumbers: [1] }), []);
});

test('a sent comment loses its pin once a later round of its step exists, a draft keeps it', () => {
  assert.deepEqual(openPinsOf([pin], { step: 'startseite', roundNumbers: [1] }), [pin]);
  assert.deepEqual(openPinsOf([pin], { step: 'startseite', roundNumbers: [1, 2] }), []);
  const draft = { ...pin, sentAt: null, afterRound: null };
  assert.deepEqual(openPinsOf([draft], { step: 'startseite', roundNumbers: [1, 2] }), [draft]);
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

test('a pin placed on the Mobil frame of a section alternative stays on Mobil; an older pin without a device sits on desktop', () => {
  const site = { direction: round1.options[0].direction, palette: null, typography: null, spacing: null, icons: null };
  const page = { sections: [], replies: [] };
  const layout = pageLayoutOf({
    option: { id: 'page', name: 'Startseite', why: '', recommended: false, page, ...site },
    rounds: [
      {
        number: 1,
        note: '',
        title: 'Kopf',
        plural: 'Varianten',
        replies: [],
        options: [{ id: 'a', name: 'Kompakt', why: '', recommended: true, page, ...site }],
      },
    ],
  });
  const phone = layout.frames.find((frame) => frame.id === 'r1:a:phone');
  const desktop = layout.frames.find((frame) => frame.id === 'r1:a:desktop');
  const spot = frameAt(layout, { x: phone.x + 40, y: phone.y + 30 });
  const placed = {
    id: 'm1',
    step: 'startseite',
    round: spot.frame.round,
    option: spot.frame.optionId,
    device: spot.frame.device,
    x: spot.x,
    y: spot.y,
    text: 'Kopf zu hoch',
    sentAt: null,
  };

  assert.equal(spot.frame, phone);
  assert.deepEqual(pinsOnCanvasOf(layout, { pins: [placed] }), [
    { id: 'm1', frameId: phone.id, number: 1, x: phone.x + 40, y: phone.y + 30, text: 'Kopf zu hoch', draft: true },
  ]);
  assert.deepEqual(pinsOnCanvasOf(layout, { pins: [{ ...placed, device: undefined }] }), [
    {
      id: 'm1',
      frameId: desktop.id,
      number: 1,
      x: desktop.x + 40,
      y: desktop.y + 30,
      text: 'Kopf zu hoch',
      draft: true,
    },
  ]);
});

test('a draft whose frame is not on the canvas is named off it, one only scrolled out of its frame is not', () => {
  const draft = { ...pin, sentAt: null, afterRound: null };
  assert.deepEqual(pinsOffCanvasOf(before, [draft]), []);
  assert.deepEqual(pinsOffCanvasOf(after, [draft]), [draft]);
  const phone = { ...before.frames[0], h: 300, contentH: 900 };
  assert.deepEqual(pinsOffCanvasOf({ ...before, frames: [phone] }, [{ ...draft, y: 800 }]), []);
});
