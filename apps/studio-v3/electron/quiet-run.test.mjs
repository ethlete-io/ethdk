import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createQuietRun } from '../src/canvas/quiet-run.ts';

test('a tick that throws ends the quiet run: the next measure goes out', () => {
  const sent = [];
  const takeOver = createQuietRun();
  const measure = (name) => {
    if (!takeOver.isOn()) sent.push(name);
  };
  const tick = () => {
    measure('during the tick');
    throw new Error('tick');
  };

  assert.throws(() => takeOver.during(tick), /^Error: tick$/u);
  measure('after the tick');
  assert.deepEqual(sent, ['after the tick']);
});
