import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { linesOf } from '../src/app/chat-lines.ts';
import { BRIEF, LOGO_PICK, TEST_LIMIT_MS, studioWith, until, workersOf } from './fixtures/fan-out-studio.mjs';
import { questionSetOf, withAnswers, withoutAnswers } from './questions.mjs';

const ASKED = JSON.stringify({ step: 'fragen', questions: [{ pictured: true }] });

const drawersOf = async (t, ...rounds) => {
  const studio = await studioWith({
    prepare: async (folder) => {
      await writeFile(join(folder, 'start/questions.json'), ASKED);
      await writeFile(join(folder, 'start/brief.json'), JSON.stringify({ idea: 'Kurz gefasst.' }));
    },
  });
  t.after(studio.close);
  await studio.open('parent-1');
  await studio.call('product:watch', studio.request);
  for (const words of rounds)
    await studio.call('chat:answer', { ...studio.request, answers: { pictured: words }, text: 'Antwort' });
  await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
  await until(async () => workersOf(await studio.launches()).length === 3, 'three drawers');
  const drawn = async () => (await studio.turns()).filter(({ role }) => role === 'worker');
  await until(async () => (await drawn()).length === 3, 'three first messages');

  return { drawers: await drawn(), brief: await readFile(join(studio.folder, 'start/brief.json'), 'utf8') };
};

for (const [product, words] of [
  ['the reported kind of answer', 'modern aber trotzem eigen. so wie bei den grossen, nur mit guten ideen'],
  ['a joiner', 'Wie meine Werkstatt am Morgen:\nHolz, Licht, „nichts Lautes“.'],
  ['a warehouse board', 'große Zahlen, die man vom Stapler aus liest; kein Schnickschnack!!'],
])
  test(
    `${product}: every drawer gets the words as typed, one page stays close`,
    { timeout: TEST_LIMIT_MS },
    async (t) => {
      const { drawers, brief } = await drawersOf(t, [words]);
      assert.ok(!brief.includes(words));
      const close = BRIEF.variants.find(({ recommended }) => recommended).id;
      for (const { variant, text } of drawers) {
        assert.ok(text.includes(words), variant);
        assert.equal(text.includes('This page stays close to what the person pictures'), variant === close);
        assert.equal(text.includes('This page may depart from what the person pictures'), variant !== close);
      }
    },
  );

test('a skipped question leaves no trace in a drawer', { timeout: TEST_LIMIT_MS }, async (t) => {
  const { drawers } = await drawersOf(t, []);
  for (const { text } of drawers) assert.doesNotMatch(text, /vorstellt|the person pictures/u);
});

test('asked again and skipped, every drawer keeps the earlier words', { timeout: TEST_LIMIT_MS }, async (t) => {
  const { drawers } = await drawersOf(t, ['ruhig, viel Holz'], []);
  for (const { variant, text } of drawers) assert.ok(text.includes('ruhig, viel Holz'), variant);
});

test('a round that goes and comes back takes only the words given in it', () => {
  const before = { wer: ['team'], pictured: ['ruhig'] };
  for (const answers of [{ pictured: [] }, { ton: ['laut'], pictured: [] }]) {
    const after = withAnswers(before, answers);
    assert.deepEqual(after.pictured, ['ruhig']);
    assert.deepEqual(withoutAnswers(after, answers), before);
  }
  assert.deepEqual(withoutAnswers(withAnswers(null, { pictured: [] }), { pictured: [] }), {});
  assert.deepEqual(withAnswers(before, { pictured: ['hell'] }).pictured, ['hell']);
});

test('Studio words the open question itself, without options', () => {
  const given = { pictured: true, text: 'Eher A oder B?', options: [{ id: 'a', label: 'A' }], recommended: ['a'] };
  const { questions } = questionSetOf(JSON.stringify({ step: 'fragen', questions: [given] }));
  assert.deepEqual([questions[0].id, questions[0].options, questions[0].recommended], ['pictured', [], []]);
  assert.doesNotMatch(questions[0].text, /A oder B/u);
  assert.deepEqual(linesOf(questions, { pictured: ['ruhig, hell'] }), [`${questions[0].text} ruhig, hell`]);
  assert.deepEqual(linesOf(questions, { pictured: [] }), [`${questions[0].text} Übersprungen`]);
});
