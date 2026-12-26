import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { compileFunction } from 'node:vm';
import * as angular from '@angular/core';
import ts from 'typescript';
import * as chatLines from '../src/app/chat-lines.ts';
import * as commentDrafts from '../src/app/comment-drafts.ts';
import { questionSetOf } from './questions.mjs';

const fixture = readFileSync(new URL('./fixtures/questions.json', import.meta.url), 'utf8');
const panelSource = readFileSync(new URL('../src/app/chat-panel.component.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(panelSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true },
});
const panelExports = {};
const panelImports = {
  '@angular/common': {},
  '@angular/core': { ...angular, effect: () => undefined },
  '@ethlete/components': { CLOCK_ICON: { name: 'et-clock' }, provideIcons: () => [] },
  '@ethlete/core': { injectCanHover: () => angular.signal(true) },
  './chat-lines': chatLines,
  './comment-drafts': commentDrafts,
  './studio-bridge': { injectStudioBridge: () => ({}) },
  './studio-state': {},
};
compileFunction(outputText, ['require', 'exports'])((id) => panelImports[id], panelExports);
const injector = angular.createEnvironmentInjector([]);
after(() => injector.destroy());

const OWN = { id: '__own', label: 'Eigene Antwort' };
const panelOf = () => angular.runInInjectionContext(injector, () => new panelExports.ChatPanelComponent());

test('an answer that excludes the rest is marked in the file, and the prompt names the mark', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');

  assert.match(prompt, /rules out all others gets `"alone": true`/);
  const data = JSON.parse(fixture);
  const [first] = data.questions[0].options;
  first.alone = true;
  data.questions[0].recommended = [first.id];
  const [question] = questionSetOf(JSON.stringify(data)).questions;
  assert.deepEqual(
    question.options.map(({ alone }) => alone),
    [true, undefined, undefined, undefined],
  );
  assert.deepEqual(questionSetOf(JSON.stringify({ step: 'fragen', questions: [question] })).questions, [question]);
  data.questions[0].recommended = data.questions[0].options.slice(0, 2).map(({ id }) => id);
  assert.throws(() => questionSetOf(JSON.stringify(data)), /"alone" zusammen mit einer anderen/);
});

test('every step the prompt offers is one a question round may have', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');
  const [, offered] = /^- `step` is (.+?): /mu.exec(prompt);
  const steps = [...offered.matchAll(/`(\w+)`/gu)].map(([, step]) => step);

  assert.ok(steps.length > 1);
  for (const step of steps) assert.equal(questionSetOf(JSON.stringify({ ...JSON.parse(fixture), step })).step, step);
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

test('every question offers Eigene Antwort, also one the agent wrote without freeText', () => {
  const data = JSON.parse(fixture);
  data.questions[0].freeText = false;
  const questions = questionSetOf(JSON.stringify(data)).questions;

  assert.deepEqual(
    questions.map((question) => question.freeText),
    [true, true],
  );
});

test('the real light or dark question offers Beides, Eigene Antwort and no unsure without a recommendation', () => {
  const panel = panelOf();
  const question = {
    id: 'mode',
    text: 'Soll die Seite hell oder dunkel sein?',
    choice: 'single',
    options: [
      { id: 'dunkel', label: 'Dunkel' },
      { id: 'hell', label: 'Hell' },
      { id: 'beides', label: 'Beides, mit Umschalter' },
    ],
    recommended: ['dunkel'],
    why: 'Ein dunkler Grund lässt Film-Cover stärker wirken.',
  };
  const [parsed] = questionSetOf(JSON.stringify({ step: 'fragen', questions: [question] })).questions;

  assert.deepEqual(
    panel.optionsOf(parsed, 'fragen').map(({ id }) => id),
    ['dunkel', 'hell', 'beides', 'unsure', '__own'],
  );
});

test('the agent prompt offers Beides for light or dark and keeps freeText to the app', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');

  assert.match(prompt, /hell oder dunkel.*„Beides“/is);
  assert.doesNotMatch(prompt, /"freeText"/);
});

test('a factual question has no recommendation, no why and no unsure', () => {
  const panel = panelOf();
  const question = {
    id: 'assets',
    text: 'Was hast du schon?',
    choice: 'single',
    options: [
      { id: 'nothing', label: 'Noch nichts' },
      { id: 'logo', label: 'Ein Logo' },
      { id: 'figma', label: 'Eine Figma-Datei' },
      { id: 'website', label: 'Eine bestehende Website' },
    ],
    why: 'Ein Satz ohne Empfehlung.',
  };
  const [parsed] = questionSetOf(JSON.stringify({ step: 'fragen', questions: [question] })).questions;

  assert.deepEqual(parsed.recommended, []);
  assert.equal(parsed.why, '');
  assert.deepEqual(
    panel.optionsOf(parsed, 'fragen').map(({ id }) => id),
    ['nothing', 'logo', 'figma', 'website', '__own'],
  );
});

test('the agent prompt gives facts no recommendation and offers an existing website', () => {
  const prompt = readFileSync(new URL('./agent-prompt.md', import.meta.url), 'utf8');

  assert.match(prompt, /question about facts.*no `recommended` and no\s+`why`/s);
  assert.match(prompt, /Eine bestehende Website/);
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

test('a single-choice question has at most one recommendation', () => {
  const data = JSON.parse(fixture);
  data.questions[1].choice = 'single';

  assert.throws(() => questionSetOf(JSON.stringify(data)), /Einzelauswahl.*höchstens eine Empfehlung, nicht 2/);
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
    assert.deepEqual(questionSetOf(JSON.stringify(data)).questions[1].recommended, []);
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
  assert.deepEqual(panel.optionsOf(set.questions[0], set.step), [...options, OWN]);
  assert.deepEqual(panel.optionsOf(question, 'start'), options);
});

test('unsure is offered only when the question has a recommendation', () => {
  const panel = panelOf();
  const [base] = questionSetOf(fixture).questions;
  const question = { ...base, recommended: [] };

  assert.deepEqual(panel.optionsOf(question, 'fragen'), [...base.options, OWN]);
});

test('checking unsure clears other picks, checking another answer clears unsure, and unchecking clears the pick', () => {
  const panel = panelOf();
  const item = { id: 'round', kind: 'questions' };
  const options = [{ id: 'keine', label: 'Keine', alone: true }];
  const isPicked = (option) => panel.isPicked(item, { question: 'audience', option });
  const setChecked = (option, checked) =>
    panel.setChecked(item.id, { question: { id: 'audience', options }, option, checked });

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

  setChecked('kinder', true);
  setChecked('__own', true);
  setChecked('keine', true);
  assert.deepEqual(['kinder', '__own', 'keine'].map(isPicked), [false, false, true]);
  setChecked('kinder', true);
  assert.deepEqual(['kinder', 'keine'].map(isPicked), [true, false]);
  setChecked('keine', true);
  setChecked('unsure', true);
  assert.deepEqual(['kinder', 'keine', 'unsure'].map(isPicked), [false, false, true]);
});

test('a question without a choice mode is refused', () => {
  const data = JSON.parse(fixture);
  delete data.questions[0].choice;

  assert.throws(() => questionSetOf(JSON.stringify(data)), /braucht "choice"/);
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
