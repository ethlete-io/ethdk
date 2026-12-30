import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES } from './fixtures/further-studio.mjs';
import { BREAK, FAILED_B, GOOD_CSS, RUN_ERROR, WISH, runRoundOf, until } from './fixtures/look-studio.mjs';

for (const one of CASES)
  for (const kind of ['start page', 'section', 'component'])
    test(`${one.id}: undo brings a draft of a ${kind} round back that an edit broke, redo takes it away again`, async (t) => {
      const studio = await runRoundOf(t, one, kind, { text: RUN_ERROR, first: GOOD_CSS });
      const step = async (channel, count) => {
        await studio.call(channel, studio.request);
        await delay(1_000);
        assert.equal(studio.shown().length, count, channel);
      };
      const canUndo = () => studio.events.findLast(({ steps }) => steps)?.steps.undo;
      await studio.say(WISH);
      await until(() => studio.shown().length === 2 && studio.isIdle() && canUndo(), 'both drafts');
      await studio.say(BREAK);
      await until(() => studio.shown().length === 1 && studio.isIdle() && canUndo(), 'the broken draft left');
      await delay(1_000);

      await step('state:undo', 2);
      await step('state:redo', 1);
      await step('state:undo', 2);
      assert.deepEqual(studio.errorLines(), [FAILED_B]);
    });
