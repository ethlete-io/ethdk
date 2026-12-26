import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import {
  addComment,
  commentIdOf,
  commentOf,
  deleteDraft,
  messageWithCommentsOf,
  readComments,
  sendDrafts,
  updateDraft,
} from './comments.mjs';

const folder = mkdtempSync(join(tmpdir(), 'studio-v3-comments-'));

after(() => rmSync(folder, { recursive: true, force: true }));

const draft = {
  step: 'logo',
  round: 1,
  option: 'a',
  optionName: 'Klar und ruhig',
  section: 'Überschrift',
  x: 312.4,
  y: 140.6,
  text: '  Die Überschrift wirkt zu schwer.  ',
};

test('a new comment lands as one draft file in comments/ with its frame and the position inside it', async () => {
  const comment = await addComment(folder, draft, new Date('2026-12-16T20:15:30Z'));

  assert.match(comment.id, /^20261216-201530-[0-9a-f]{4}$/);
  const files = readdirSync(join(folder, 'comments'));
  assert.deepEqual(files, [`${comment.id}.json`]);
  assert.deepEqual(JSON.parse(readFileSync(join(folder, 'comments', files[0]), 'utf8')), {
    id: comment.id,
    step: 'logo',
    round: 1,
    option: 'a',
    optionName: 'Klar und ruhig',
    section: 'Überschrift',
    x: 312,
    y: 141,
    text: 'Die Überschrift wirkt zu schwer.',
    createdAt: '2026-12-16T20:15:30.000Z',
    adoptedRound: null,
    device: null,
    sentAt: null,
    afterRound: null,
  });
});

test('comments read back oldest first, a comment on "Aktuell" has no round', async () => {
  await addComment(folder, { ...draft, round: null, text: 'Später' }, new Date('2026-12-16T20:20:00Z'));
  await addComment(folder, { ...draft, text: 'Früher' }, new Date('2026-12-16T20:10:00Z'));

  const { comments, errors } = await readComments(folder);
  assert.deepEqual(errors, []);
  assert.deepEqual(
    comments.map((comment) => [comment.text, comment.round]),
    [
      ['Früher', 1],
      ['Die Überschrift wirkt zu schwer.', 1],
      ['Später', null],
    ],
  );
});

test('an unreadable comment file becomes an error and the others still load', async () => {
  const other = mkdtempSync(join(tmpdir(), 'studio-v3-comments-bad-'));
  try {
    mkdirSync(join(other, 'comments'));
    writeFileSync(join(other, 'comments', 'kaputt.json'), '{"id":"kaputt","step":"logo"}');
    await addComment(other, draft);

    const { comments, errors } = await readComments(other);
    assert.equal(comments.length, 1);
    assert.deepEqual(errors, [
      'comments/kaputt.json ist ungültig: Kommentar "kaputt" braucht "round" als Zahl ab 1 oder null',
    ]);
  } finally {
    rmSync(other, { recursive: true, force: true });
  }
});

test('a comment without text or outside its frame is refused', () => {
  const valid = { ...draft, id: commentIdOf(new Date('2026-12-16T20:15:30Z'), 'abcd') };
  assert.throws(() => commentOf({ ...valid, text: '   ' }), /hat keinen Text/);
  assert.throws(() => commentOf({ ...valid, x: -1 }), /"x" und "y" im Frame/);
  assert.throws(() => commentOf({ ...valid, step: 'unbekannt' }), /keinen gültigen "step"/);
});

test('a draft can be edited and deleted until it is sent, then it is fixed', async () => {
  const other = mkdtempSync(join(tmpdir(), 'studio-v3-drafts-'));
  try {
    const first = await addComment(other, draft, new Date('2026-12-16T20:00:00Z'));
    const second = await addComment(other, { ...draft, text: 'Weg damit' }, new Date('2026-12-16T20:01:00Z'));
    await updateDraft(other, { id: first.id, text: '  Etwas leichter  ' });
    await deleteDraft(other, second.id);

    const [sent] = await sendDrafts(other, [first.id], {
      newestRoundOf: () => 3,
      now: new Date('2026-12-16T20:05:00Z'),
    });
    assert.equal(sent.text, 'Etwas leichter');
    assert.deepEqual((await readComments(other)).comments, [
      { ...sent, sentAt: '2026-12-16T20:05:00.000Z', afterRound: 3 },
    ]);
    await assert.rejects(updateDraft(other, { id: first.id, text: 'zu spät' }), /schon gesendet/);
    await assert.rejects(deleteDraft(other, first.id), /schon gesendet/);
  } finally {
    rmSync(other, { recursive: true, force: true });
  }
});

test('a comment written before drafts existed counts as sent', () => {
  const legacy = commentOf({ ...draft, id: 'alt', createdAt: '2026-12-16T22:13:48.461Z' });
  assert.equal(legacy.sentAt, '2026-12-16T22:13:48.461Z');
  assert.equal(legacy.afterRound, null);
});

test('the agent message lists each comment with its frame and the point in it, also without typed text', () => {
  const at = (text, extra) => ({ ...commentOf({ ...draft, id: 'x', text }), ...extra });
  const message = messageWithCommentsOf('', [
    at('Grün ist zu kalt', { round: 2, optionName: 'Wald', section: 'Button', x: 40, y: 300 }),
    at('Mehr Kontrast', { round: null, adoptedRound: 1, optionName: 'Salbei', section: null, x: 500, y: 12 }),
    at('Text zu blass', { round: 2, optionName: 'Moos', section: 'Karten', x: 10, y: 520 }),
    at('Kopf zu hoch', { round: 3, device: 'phone', optionName: 'Kompakt', section: 'Kopf', x: 20, y: 30 }),
  ]);

  assert.equal(
    message,
    [
      'Kommentare (Punkt in Pixeln ab der linken oberen Ecke des Frames):',
      '1. Zu „Wald“ aus Runde 2, Bereich Button, Punkt x 40 / y 300: Grün ist zu kalt',
      '2. Zu aktueller Stand „Salbei“ (aus Runde 1), Punkt x 500 / y 12: Mehr Kontrast',
      '3. Zu „Moos“ aus Runde 2, Bereich Karten, Punkt x 10 / y 520: Text zu blass',
      '4. Zu „Kompakt“ (Mobil) aus Runde 3, Bereich Kopf, Punkt x 20 / y 30: Kopf zu hoch',
    ].join('\n'),
  );
  const [, line] = messageWithCommentsOf('', [
    commentOf({ ...draft, id: 'x', section: 'Karten', sdkPart: 'et-button' }),
  ]).split('\n');
  assert.match(line, /, Bereich Karten · et-button, Punkt/u);
  assert.match(messageWithCommentsOf('Bitte wärmer', [at('Grün', {})]), /^Bitte wärmer\n\nKommentare/);
  assert.equal(messageWithCommentsOf('Nur Text', []), 'Nur Text');
});

test('a draft on a start page round without a section or part is read, and sent as one on the whole page', async () => {
  const folderB = mkdtempSync(join(tmpdir(), 'studio-v3-comments-whole-page-'));
  try {
    const page = { ...draft, step: 'startseite', round: 1, section: null };
    const whole = await addComment(folderB, page, new Date('2026-12-16T20:00:01Z'));
    await addComment(folderB, { ...page, sectionId: 'hero' }, new Date('2026-12-16T20:00:02Z'));
    await addComment(folderB, { ...page, round: null }, new Date('2026-12-16T20:00:03Z'));

    const { comments, errors } = await readComments(folderB);

    assert.deepEqual(errors, []);
    assert.equal(comments.length, 3);
    assert.equal(comments[0].id, whole.id);
    const lines = messageWithCommentsOf('', comments).split('\n').slice(1);
    assert.deepEqual(
      lines.map((line) => line.includes(', ganze Seite')),
      [true, false, true],
    );
  } finally {
    rmSync(folderB, { recursive: true, force: true });
  }
});
