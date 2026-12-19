import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openPinsOf } from '../src/app/canvas-layout.ts';
import { addComment, commentOf, messageWithCommentsOf, readComments } from './comments.mjs';

const pinOn = (id, pageId) => ({
  id,
  step: 'startseite',
  round: null,
  option: 'current',
  optionName: 'Aktuell',
  sectionId: 'hero',
  sectionY: 20,
  x: 40,
  y: 60,
  text: `Pin ${id}`,
  sentAt: null,
  afterRound: null,
  ...(pageId ? { pageId } : {}),
});

test('a pin on a section of one page never shows on another page with the same section id', () => {
  const pins = [pinOn('start-pin'), pinOn('library-pin', 'bibliotheksseite')];

  assert.deepEqual(
    openPinsOf(pins, { step: 'startseite', rounds: [], pageId: 'start' }).map((pin) => pin.id),
    ['start-pin'],
  );
  assert.deepEqual(
    openPinsOf(pins, { step: 'startseite', rounds: [], pageId: 'bibliotheksseite' }).map((pin) => pin.id),
    ['library-pin'],
  );
  assert.deepEqual(
    openPinsOf(pins, { step: 'startseite', rounds: [] }).map((pin) => pin.id),
    ['start-pin'],
  );
});

test('a comment keeps the page it was placed on, and the agent hears the page', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'page-pins-'));
  try {
    const draft = pinOn('x', 'bibliotheksseite');
    await addComment(folder, draft, new Date('2026-12-18T10:00:00.000Z'));
    await addComment(folder, { ...draft, pageId: 'start' }, new Date('2026-12-18T10:00:01.000Z'));
    const { comments, errors } = await readComments(folder);

    assert.deepEqual(errors, []);
    assert.deepEqual(
      comments.map((comment) => comment.pageId ?? null),
      ['bibliotheksseite', null],
    );
    assert.match(messageWithCommentsOf('', [comments[0]]), /Seite bibliotheksseite, Abschnitt hero/u);
    assert.doesNotMatch(messageWithCommentsOf('', [comments[1]]), /Seite /u);
    assert.throws(() => commentOf({ ...pinOn('bad'), pageId: 'Bib Seite' }), /Seiten-id/u);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
