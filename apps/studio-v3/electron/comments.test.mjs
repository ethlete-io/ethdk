import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { addComment, commentIdOf, commentOf, readComments } from './comments.mjs';

const folder = mkdtempSync(join(tmpdir(), 'studio-v3-comments-'));

after(() => rmSync(folder, { recursive: true, force: true }));

const draft = {
  step: 'richtung',
  round: 1,
  option: 'a',
  optionName: 'Klar und ruhig',
  section: 'Überschrift',
  x: 312.4,
  y: 140.6,
  text: '  Die Überschrift wirkt zu schwer.  ',
};

test('a new comment lands as one file in comments/ with its frame and the position inside it', async () => {
  const comment = await addComment(folder, draft, new Date('2026-12-16T20:15:30Z'));

  assert.match(comment.id, /^20261216-201530-[0-9a-f]{4}$/);
  const files = readdirSync(join(folder, 'comments'));
  assert.deepEqual(files, [`${comment.id}.json`]);
  assert.deepEqual(JSON.parse(readFileSync(join(folder, 'comments', files[0]), 'utf8')), {
    id: comment.id,
    step: 'richtung',
    round: 1,
    option: 'a',
    optionName: 'Klar und ruhig',
    section: 'Überschrift',
    x: 312,
    y: 141,
    text: 'Die Überschrift wirkt zu schwer.',
    createdAt: '2026-12-16T20:15:30.000Z',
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
    writeFileSync(join(other, 'comments', 'kaputt.json'), '{"id":"kaputt","step":"richtung"}');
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
