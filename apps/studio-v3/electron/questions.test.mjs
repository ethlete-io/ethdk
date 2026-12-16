import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { compileFunction } from 'node:vm';
import * as angular from '@angular/core';
import ts from 'typescript';
import { questionSetOf } from './questions.mjs';

const fixture = readFileSync(new URL('./fixtures/questions.json', import.meta.url), 'utf8');
const panelSource = readFileSync(new URL('../src/app/chat-panel.component.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(panelSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true },
});
const panelExports = {};
const panelImports = {
  '@angular/core': angular,
  '@ethlete/components': {},
  './studio-bridge': { UNSURE_ID: 'unsure' },
};
compileFunction(outputText, ['require', 'exports'])((id) => panelImports[id], panelExports);
const injector = angular.createEnvironmentInjector([]);
after(() => injector.destroy());

const panelOf = () => angular.runInInjectionContext(injector, () => new panelExports.ChatPanelComponent());

test('the agent prompt requires every pair of multiple-choice options to be compatible', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');

  assert.match(prompt, /"multiple".*only if every option can be combined with every other option/);
  assert.match(prompt, /If any pair conflicts, use `choice: "single"` .* or reword the options/);
});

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

test('a recommended answer cannot produce two badges through a repeated option id', () => {
  const data = JSON.parse(fixture);
  const question = data.questions[1];
  question.choice = 'single';
  question.recommended = ['natuerlich'];
  question.options.push({ id: 'natuerlich', label: 'Ruhig und warm' });

  assert.throws(() => questionSetOf(JSON.stringify(data)), /Antwort-IDs.*eindeutig/);
});

test('the agent cannot use a reserved option as the single recommendation', () => {
  const data = JSON.parse(fixture);
  const question = data.questions[1];
  question.choice = 'single';
  for (const id of ['unsure', '__own']) {
    question.options.push({ id, label: id });
    question.recommended = [id];
    assert.throws(() => questionSetOf(JSON.stringify(data)), /genau eine Empfehlung, nicht 0/);
    question.options.pop();
  }
});

test('Eigene Antwort is the last rendered option for both choice modes', () => {
  const panel = panelOf();
  const [base] = questionSetOf(fixture).questions;

  for (const choice of ['single', 'multiple']) {
    const question = { ...base, choice, recommended: ['erwachsene'], freeText: true };
    assert.deepEqual(
      panel.optionsOf(question, 'fragen').map(({ id }) => id),
      [...base.options.map(({ id }) => id), 'unsure', '__own'],
    );
  }
});

test('the start question keeps Noch nichts and hides unsure, even in saved rounds containing it', () => {
  const panel = panelOf();
  const options = [
    { id: 'figma', label: 'Eine Figma-Datei' },
    { id: 'logo', label: 'Ein Logo' },
    { id: 'nothing', label: 'Noch nichts' },
  ];
  const question = {
    id: 'assets',
    text: 'Was hast du schon?',
    options: [...options, { id: 'unsure', label: 'Weiß ich nicht, empfiehl mir was' }],
    recommended: ['nothing'],
    choice: 'single',
  };
  const set = questionSetOf(JSON.stringify({ step: 'start', questions: [question] }));

  assert.deepEqual(set.questions[0].options, options);
  assert.deepEqual(panel.optionsOf(set.questions[0], set.step), options);
  assert.deepEqual(panel.optionsOf(question, 'start'), options);
});

test('unsure is offered only when the question has a recommendation', () => {
  const panel = panelOf();
  const [base] = questionSetOf(fixture).questions;
  const question = { ...base, recommended: [] };

  assert.deepEqual(panel.optionsOf(question, 'fragen'), base.options);
});

test('checking unsure clears other picks, checking another answer clears unsure, and unchecking clears the pick', () => {
  const panel = panelOf();
  const item = { id: 'round', kind: 'questions' };
  const isPicked = (option) => panel.isPicked(item, { question: 'audience', option });
  const setChecked = (option, checked) => panel.setChecked(item.id, { question: 'audience', option, checked });

  setChecked('kinder', true);
  setChecked('__own', true);
  setChecked('unsure', true);
  setChecked('unsure', true);
  assert.equal(isPicked('kinder'), false);
  assert.equal(isPicked('__own'), false);
  assert.equal(isPicked('unsure'), true);

  setChecked('kinder', true);
  setChecked('__own', true);
  assert.equal(isPicked('unsure'), false);
  assert.equal(isPicked('kinder'), true);
  assert.equal(isPicked('__own'), true);

  setChecked('kinder', false);
  setChecked('kinder', false);
  assert.equal(isPicked('kinder'), false);
  assert.equal(isPicked('__own'), true);

  setChecked('unsure', true);
  setChecked('unsure', false);
  assert.equal(isPicked('unsure'), false);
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
