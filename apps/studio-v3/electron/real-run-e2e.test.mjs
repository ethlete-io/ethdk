import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { outputTokensOf, stepsOf } from '../e2e/real-run-steps.mjs';
import { alternativeOf, CASES, pageTurnOf } from './fixtures/further-studio.mjs';

const script = fileURLToPath(new URL('../e2e/real-run.mjs', import.meta.url));

test(
  'real-run.mjs drives the fake agent from the brief through every guided step and the start page pick to fertig and writes summary.md',
  { timeout: 400_000 },
  async (t) => {
    await mkdir(join(homedir(), '.cache'), { recursive: true });
    const dir = await mkdtemp(join(homedir(), '.cache', 'studio-real-run-e2e-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const brief = join(dir, 'brief.txt');
    await writeFile(brief, 'Eine Seite für einen Fußballclub.');
    const out = join(dir, 'out');
    const code = await new Promise((done) => {
      const child = spawn(
        'node',
        [script, '--brief', brief, '--out', out, '--agent', 'fake', '--record', join(dir, 'records')],
        { stdio: 'ignore', env: { ...process.env, FAKE_AGENT_PICTURE_QUESTION: '1' } },
      );
      child.once('exit', done);
    });
    const summary = await readFile(join(out, 'summary.md'), 'utf8');

    assert.equal(code, 0, summary);
    assert.match(summary, /stop reason: fertig/u);
    assert.match(summary, /recorder dir: .*records/u);
    const rows = summary.split('\n').filter((line) => /^\| \d+ \|/u.test(line));
    assert.ok(rows.length >= 2, summary);
    assert.ok(
      rows.some((row) => row.includes('logo Runde 1')),
      summary,
    );
    assert.doesNotMatch(summary, /richtung/iu);
    assert.ok(
      rows.some((row) => row.includes('Fragen (startseite)')),
      summary,
    );
    assert.ok(
      rows.some((row) => /startseite Runde 1/u.test(row)),
      summary,
    );
    assert.ok(
      rows.some((row) => row.includes('Seite Kontakt bauen')),
      summary,
    );
    assert.ok(
      rows.some((row) => row.includes('Seite kontakt Runde 1')),
      summary,
    );
    assert.ok(
      rows.every((row) => /\.png/u.test(row)),
      'every step has a shot',
    );
  },
);

test('a steps file with an unknown step, no position or two selections is refused by its number', () => {
  const refused = (step) => () => stepsOf(JSON.stringify([{ do: 'undo' }, step]));
  assert.throws(refused({ do: 'zoom' }), /step 2 .*"do" is one of/u);
  assert.throws(refused({ do: 'pick', at: 0 }), /step 2 .*"at" is a position/u);
  assert.throws(refused({ do: 'message', text: ' ' }), /step 2 .*"text" is missing/u);
  assert.throws(refused({ do: 'message', text: 'Enger', section: 1, state: 1 }), /step 2 .*exclude/u);
});

test('the output tokens of turns that run side by side add up, also from lines cut in two', () => {
  const chunks = [
    { key: 'a', chunk: '{"type":"result","usage":{"output' },
    { key: 'b', chunk: '{"type":"turn.completed","usage":{"output_tokens":5}}\n' },
    { key: 'a', chunk: '_tokens":40}}\n{"type":"assistant"}\n' },
  ];
  assert.equal(outputTokensOf(chunks), 45);
  assert.equal(outputTokensOf([{ key: 'a', chunk: '{"type":"result"}\n' }]), null);
});

const FIRST = 'Merk dir meine Wünsche.';
const SECTION = 'Zeig mir das hier in zwei Fassungen.';
const STATES = 'Zeichne auch die anderen Zustände.';
const IN_STATE = 'Hier etwas ruhiger.';
const QUESTION = 'Wie ruhig soll es werden?';

const scriptOf = ({ pages }) => {
  const [first] = pages;
  const { id, name } = first.section;
  const dir = `pages/${first.id}/${id}-round-1`;
  const html = `<h2>${name} neu</h2><p>${first.text}</p>`;
  const wishes = pages.map(({ wish }) => ({ text: wish, met: false }));

  return [
    { when: FIRST, say: 'Gemerkt.', tokens: 11, files: { 'start/brief.json': JSON.stringify({ idea: 'x', wishes }) } },
    { ...pageTurnOf(first), tokens: 22 },
    {
      when: SECTION,
      say: 'Zwei Fassungen gezeichnet.',
      files: {
        ...alternativeOf(dir, 'a', { html, css: 'p { padding: 8px; }' }),
        ...alternativeOf(dir, 'b', { html, css: 'p { padding: 40px; }', more: { recommended: false } }),
        [`${dir}/b.json`]: '{',
      },
    },
    {
      when: [`${dir}/b.json`],
      say: 'Behoben.',
      files: { [`${dir}/b.json`]: JSON.stringify({ name: 'Weg b', why: 'Weil.' }) },
    },
    {
      when: STATES,
      say: 'Zwei Zustände gezeichnet.',
      files: {
        [`pages/${first.id}/content.drawings.html`]:
          '<page data-drawing="Ruhig"></page>\n<page data-drawing="Voll" [fehlt]="true"></page>',
      },
    },
    {
      when: IN_STATE,
      say: 'Eine Frage dazu.',
      files: {
        'start/questions.json': JSON.stringify({
          step: 'startseite',
          questions: [
            {
              id: 'ruhe',
              text: QUESTION,
              choice: 'single',
              options: [
                { id: 'etwas', label: 'Etwas' },
                { id: 'sehr', label: 'Sehr' },
              ],
              recommended: ['sehr'],
            },
          ],
        }),
      },
    },
  ];
};

const STEPS = [
  { do: 'message', text: FIRST },
  { do: 'wish', at: 1 },
  { do: 'pick', at: 2 },
  { do: 'message', text: SECTION, section: 1 },
  { do: 'pick', at: 2 },
  { do: 'message', text: STATES },
  { do: 'message', text: IN_STATE, state: 1 },
  { do: 'pick', at: 9, optional: true },
  { do: 'undo' },
  { do: 'redo' },
];

for (const one of CASES) {
  test(
    `real-run.mjs --steps walks every kind of step on ${one.id} and records what each one brought`,
    { timeout: 900_000 },
    async (t) => {
      await mkdir(join(homedir(), '.cache'), { recursive: true });
      const dir = await mkdtemp(join(homedir(), '.cache', `studio-real-run-steps-${one.id}-`));
      t.after(() => rm(dir, { recursive: true, force: true }));
      const [brief, script_, steps] = ['brief.txt', 'script.json', 'steps.json'].map((name) => join(dir, name));
      const [page] = one.pages;
      const section = page.html.match(/data-section="([^"]+)"/u)[1];
      const entries = JSON.stringify(
        scriptOf({ pages: [{ ...page, section: { ...page.section, id: section } }, one.pages[1]] }),
      );
      await writeFile(brief, 'Eine Seite für uns.');
      await writeFile(script_, entries);
      await writeFile(steps, JSON.stringify(STEPS));
      const out = process.env.REAL_RUN_STEPS_OUT ? join(process.env.REAL_RUN_STEPS_OUT, one.id) : join(dir, 'out');
      const code = await new Promise((done) => {
        const child = spawn(
          'node',
          [script, '--brief', brief, '--out', out, '--steps', steps, '--record', join(dir, 'records')],
          { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, FAKE_AGENT_SCRIPT: script_ } },
        );
        child.once('exit', done);
      });
      const summary = await readFile(join(out, 'summary.md'), 'utf8');
      assert.equal(code, 0, summary);
      const records = JSON.parse(await readFile(join(out, 'steps.json'), 'utf8'));
      const [told, wished, picked, asked, pickedAgain, drew, inState, skipped, undone, redone] = records;
      const all = one.pages.map(({ wish }) => wish);

      assert.deepEqual(
        records.map(({ step }) => step.do),
        STEPS.map((step) => step.do),
      );
      assert.deepEqual(told.wishesAfter, { offered: all, met: [] });
      assert.equal(told.outputTokens, 11);
      assert.equal(wished.done, all[0]);
      assert.equal(wished.outputTokens, 22);
      assert.deepEqual(wished.wishesBefore, { offered: all, met: [] });
      assert.deepEqual(wished.wishesAfter.met, [all[0]]);
      assert.match(picked.done, /r1:b:/u);
      assert.match(asked.done, new RegExp(`Im Kontext: ${page.name}`, 'u'));
      assert.ok(
        asked.repairs.some(({ text }) => text.includes('b.json')),
        JSON.stringify(asked.repairs),
      );
      assert.deepEqual(pickedAgain.repairs, [], 'the line of a pick is no repair');
      assert.match(pickedAgain.done, /^section:.*r1:b:/u);
      assert.ok(
        drew.notes.some(({ text }) => text.includes('Nicht zu setzen: fehlt')),
        JSON.stringify(drew.notes),
      );
      assert.match(inState.done, /„Ruhig“/u);
      assert.deepEqual(inState.questions, [{ text: QUESTION, answer: 'Sehr' }]);
      assert.match(skipped.notPossible, /no variant 9/u);
      assert.equal(undone.done, 'Rückgängig');
      assert.equal(redone.done, 'Wiederholen');
      for (const { shots, seconds, errors } of records) {
        assert.deepEqual(errors, []);
        assert.ok(seconds >= 0);
        for (const device of ['desktop', 'phone']) assert.ok(PNG.sync.read(await readFile(shots[device])).width > 0);
      }
      assert.match(summary, /## Step 10: redo/u);
    },
  );
}

const ALONE = 'Das hier bitte enger.';

for (const one of CASES)
  test(`real-run.mjs names a section again and after another one on ${one.id}`, { timeout: 900_000 }, async (t) => {
    await mkdir(join(homedir(), '.cache'), { recursive: true });
    const dir = await mkdtemp(join(homedir(), '.cache', `studio-real-run-place-${one.id}-`));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const [brief, script_, stepsFile] = ['brief.txt', 'script.json', 'steps.json'].map((name) => join(dir, name));
    const [page] = one.pages;
    const wishes = one.pages.map(({ wish }) => ({ text: wish, met: false }));
    const entries = [
      { when: FIRST, say: 'Gemerkt.', files: { 'start/brief.json': JSON.stringify({ idea: 'x', wishes }) } },
      pageTurnOf(page),
      { when: ALONE, say: 'Gut.', files: {} },
      { when: SECTION, say: 'Gut.', files: {} },
    ];
    const steps = [
      { do: 'message', text: FIRST },
      { do: 'wish', at: 1 },
      { do: 'pick', at: 1 },
      { do: 'message', text: ALONE, section: 2 },
      { do: 'message', text: ALONE, section: 2 },
      { do: 'message', text: SECTION, section: 1 },
      { do: 'message', text: ALONE, section: 2 },
    ];
    await writeFile(brief, 'Eine Seite für uns.');
    await writeFile(script_, JSON.stringify(entries));
    await writeFile(stepsFile, JSON.stringify(steps));
    const out = join(dir, 'out');
    const code = await new Promise((done) => {
      const child = spawn(
        'node',
        [script, '--brief', brief, '--out', out, '--steps', stepsFile, '--record', join(dir, 'records')],
        { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, FAKE_AGENT_SCRIPT: script_ } },
      );
      child.once('exit', done);
    });
    const summary = await readFile(join(out, 'summary.md'), 'utf8');
    assert.equal(code, 0, summary);
    const records = JSON.parse(await readFile(join(out, 'steps.json'), 'utf8'));
    const contexts = records.slice(3, 7).map(({ done }) => done.split('Im Kontext: ')[1]);
    assert.equal(contexts[0], contexts[1], 'the section named again');
    assert.equal(contexts[0], contexts[3], 'the section after another one');
    assert.notEqual(contexts[2], contexts[0]);
  });
