import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES } from './fixtures/further-studio.mjs';
import { AGAIN, FAILED_B, RUN_ERROR, WISH, runRoundOf, until } from './fixtures/look-studio.mjs';

for (const one of CASES)
  for (const kind of ['start page', 'section', 'component']) {
    test(`${one.id}: a draft of a ${kind} round that still shows only its error after the repair leaves it until it is drawn`, async (t) => {
      const studio = await runRoundOf(t, one, kind, { text: RUN_ERROR });
      await studio.say(WISH);
      await until(() => studio.shown().length === 1 && studio.isIdle(), 'one draft is left');

      assert.deepEqual(studio.shown(), [['a', false]]);
      assert.equal(await studio.asks(), 1, 'one repair came first');
      assert.deepEqual(studio.errorLines(), [FAILED_B]);

      await studio.say(AGAIN);
      await until(() => studio.shown().length === 2 && studio.isIdle(), 'the draft that is drawn now is back');
      assert.deepEqual(studio.errorLines(), [FAILED_B]);
    });

    test(`${one.id}: a draft of a ${kind} round that is only not ready stays in it`, async (t) => {
      const studio = await runRoundOf(t, one, kind, { text: null });
      await studio.say(WISH);
      await until(async () => (await studio.asks()) === 1, 'the repair');
      await until(() => studio.shown().length === 2 && studio.isIdle(), 'the round');
      await delay(1_000);

      assert.deepEqual(studio.shown(), [
        ['a', true],
        ['b', false],
      ]);
      assert.deepEqual(studio.errorLines(), []);
    });
  }

for (const one of CASES)
  test(`${one.id}: a draft of a shared section that still shows only its error after the repair is not offered on a further page either`, async (t) => {
    const studio = await runRoundOf(t, one, 'section', { text: RUN_ERROR });
    const ids = () => studio.shown().map(([id]) => id);
    await studio.say(WISH);
    await until(() => ids().length === 1 && studio.isIdle(), 'one draft is left');

    await studio.call('page:show', { ...studio.request, pageId: 'zweite' });
    const start = () => studio.events.findLast(({ type }) => type === 'start');
    await until(() => start().pageId === 'zweite', 'the further page');
    assert.deepEqual(ids(), ['a']);
    assert.deepEqual(
      start().pages.map(({ openRounds }) => openRounds.map(({ count }) => count)),
      [[1], [1]],
    );

    await studio.say(AGAIN);
    await until(() => ids().length === 2 && studio.isIdle(), 'the draft that is drawn now is back');
  });
