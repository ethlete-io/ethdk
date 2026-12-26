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
    for (const channel of ['state:undo', 'state:redo', 'state:undo', 'state:undo']) {
      await delay(1000);
      studio.events.length = 0;
      await studio.call(channel);
      await delay(1500);
      counts.push(studio.events.filter(({ type }) => type === 'start').length);
    }
    assert.deepEqual(counts, [1, 1, 1, 1]);
  });
}
