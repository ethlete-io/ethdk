import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import {
  BRIEF,
  LOGO_PICK,
  TEST_LIMIT_MS,
  busyEnds,
  drawnOf,
  lastStart,
  studioWith,
  until,
  workersOf,
} from './fixtures/fan-out-studio.mjs';

for (const [product, text, labels] of [
  ['Lagerleitstand', 'Wer schaut zuerst auf die Tafel?', ['Schichtleitung', 'Fahrer']],
  ['Tischlerei', 'Womit fragen Kunden an?', ['Telefon', 'Formular']],
])
  test(
    `${product}: the lead asks and plans in one turn, the round is drawn and told as a round`,
    { timeout: TEST_LIMIT_MS },
    async (t) => {
      const outcomes = [];
      const studio = await studioWith({ notify: ({ outcome }) => outcomes.push(outcome) });
      t.after(studio.close);
      const options = labels.map((label, at) => ({ id: `o${at}`, label }));
      const questions = [{ id: 'zuerst', text, choice: 'single', options }];
      await writeFile(
        join(studio.dir, 'asks.json'),
        JSON.stringify({ step: 'startseite', whileDrawing: true, questions }),
      );
      const cards = () => studio.events.filter(({ type, set }) => type === 'questions' && set.questions.length);
      await studio.call('product:watch', studio.request);
      await studio.call('option:adopt', { ...studio.request, ...LOGO_PICK });
      await studio.open('parent-1');
      await until(async () => workersOf(await studio.launches()).length === 3, 'three workers');
      await until(() => cards().length, 'the card');
      await delay(300);
      assert.deepEqual([busyEnds(studio.events), outcomes], [0, []]);

      for (const { id } of BRIEF.variants) await studio.open(`${id}-1`);
      await until(() => outcomes.length, 'the notice');
      await delay(300);
      assert.equal(drawnOf(lastStart(studio.events)).length, 3);
      assert.deepEqual(
        cards().map(({ set }) => set.questions[0].text),
        [text],
      );
      assert.deepEqual(outcomes, ['round']);
    },
  );
