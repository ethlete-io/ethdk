import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { begun } from './fixtures/state-steps-studio.mjs';

for (const one of CASES) {
  test(`${one.id}: one step sends one start event`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickType();
    await studio.pickPage();
    await until(studio.isNamed, 'the names');
    await studio.settled();
    const counts = [];
    const taken = [];
    for (const channel of ['state:undo', 'state:redo', 'state:undo', 'state:undo']) {
      await delay(1000);
      studio.events.length = 0;
      await studio.call(channel);
      await delay(1500);
      const starts = studio.events.filter(({ type }) => type === 'start');
      counts.push(starts.length);
      taken.push(...starts.map(({ stepsTaken }) => stepsTaken));
    }
    assert.deepEqual(counts, [1, 1, 1, 1]);
    assert.deepEqual(taken, [1, 2, 3, 4], 'each says that a step brought it');
    studio.events.length = 0;
    await studio.call('state:go', { state: (await studio.history()).states.at(-1).id });
    assert.equal(studio.events.findLast(({ type }) => type === 'start').stepsTaken, 5, 'the way back too');
    studio.events.length = 0;
    await studio.pickType();
    await until(() => studio.events.some(({ type }) => type === 'start'), 'the state of the pick');
    assert.equal(studio.events.findLast(({ type }) => type === 'start').stepsTaken, 5, 'a pick is no step');
  });
}
