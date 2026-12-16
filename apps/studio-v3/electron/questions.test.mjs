import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { questionSetOf } from './questions.mjs';

const fixture = readFileSync(new URL('./fixtures/questions.json', import.meta.url), 'utf8');

test('a real question round keeps step, options and recommendations', () => {
  const set = questionSetOf(fixture);

  assert.equal(set.step, 'fragen');
  assert.deepEqual(
    set.questions.map((question) => question.id),
    ['audience', 'feeling'],
  );
  assert.equal(set.questions[0].options.length, 4);
  assert.deepEqual(set.questions[0].recommended, ['erwachsene', 'nachhaltig']);
  assert.match(set.questions[1].why, /Frische/);
});

test('a question offers a free-text answer only when the agent asks for one', () => {
  const data = JSON.parse(fixture);
  data.questions[0].freeText = true;
  const [audience, feeling] = questionSetOf(JSON.stringify(data)).questions;

  assert.equal(audience.freeText, true);
  assert.equal(feeling.freeText, false);
});

test('the agent decides per question between single and multiple choice', () => {
  const data = JSON.parse(fixture);
  data.questions[1].choice = 'single';
  data.questions[1].recommended = ['natuerlich'];
  const [audience, feeling] = questionSetOf(JSON.stringify(data)).questions;

  assert.equal(audience.choice, 'multiple');
  assert.equal(feeling.choice, 'single');
  assert.deepEqual(feeling.recommended, ['natuerlich']);
});

test('a single-choice question needs exactly one recommendation', () => {
  const data = JSON.parse(fixture);
  data.questions[1].choice = 'single';

  assert.throws(() => questionSetOf(JSON.stringify(data)), /Einzelauswahl.*genau eine Empfehlung, nicht 2/);
  data.questions[1].recommended = [];
  assert.throws(() => questionSetOf(JSON.stringify(data)), /genau eine Empfehlung, nicht 0/);
});

test('a question without a choice mode is refused', () => {
  const data = JSON.parse(fixture);
  delete data.questions[0].choice;

  assert.throws(() => questionSetOf(JSON.stringify(data)), /braucht "choice"/);
});

test('the richtung step has no questions', () => {
  assert.deepEqual(questionSetOf('{ "step": "richtung", "questions": [] }'), { step: 'richtung', questions: [] });
});

test('recommendations of unknown options are dropped', () => {
  const data = JSON.parse(fixture);
  data.questions[0].recommended = ['erwachsene', 'gibt-es-nicht'];

  assert.deepEqual(questionSetOf(JSON.stringify(data)).questions[0].recommended, ['erwachsene']);
});

test('invalid files are refused with a readable reason', () => {
  assert.throws(() => questionSetOf('{ "step": "ende" }'), /"step" muss/);
  assert.throws(
    () => questionSetOf('{ "step": "fragen", "questions": [{ "id": "a", "text": "A?" }] }'),
    /keine Antworten/,
  );
  assert.throws(
    () =>
      questionSetOf(
        '{ "step": "fragen", "questions": [{ "id": "a", "text": "A?", "choice": "single", "options": [{ "id": "x" }] }] }',
      ),
    /braucht "id" und "label"/,
  );
  assert.throws(() => questionSetOf('{'), SyntaxError);
});
