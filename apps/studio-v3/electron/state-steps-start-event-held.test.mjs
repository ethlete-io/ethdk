import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { begun } from './fixtures/state-steps-studio.mjs';
import { JOURNAL } from './start-page-replace.mjs';

const held = (t, name, isHere) => {
  const real = fs[name];
  let count = 0;
  fs[name] = async (...args) => {
    if (await isHere(...args)) {
      count++;
      await delay(1000);
    }

    return real(...args);
  };
  syncBuiltinESMExports();
  t.after(() => {
    fs[name] = real;
    syncBuiltinESMExports();
  });

  return () => count;
};

for (const one of CASES) {
  const holds = {
    'its files are being written': (t, { folder }) => held(t, 'rm', (path) => String(path) === join(folder, JOURNAL)),
    'the history is being written': (t, { dir }) =>
      held(t, 'rename', async (_from, to) => {
        if (String(to) !== join(dir, 'history.json')) return false;

        return !JSON.parse(await fs.readFile(_from, 'utf8')).aim;
      }),
  };
  for (const [where, holdOf] of Object.entries(holds))
    test(`${one.id}: a step sends one start event, of its files and its steps, when Studio reads while ${where}`, async (t) => {
      const studio = await begun(t, one);
      await studio.pickType();
      await studio.pickPage();
      await until(studio.isNamed, 'the names');
      await studio.settled();
      const holdsOf = holdOf(t, studio);
      const channels = ['state:undo', 'state:redo', 'state:undo', 'state:undo'];
      for (const [index, channel] of channels.entries()) {
        await delay(1000);
        studio.events.length = 0;
        const steps = await studio.call(channel);
        await delay(1000);
        const starts = studio.events.filter(({ type }) => type === 'start');
        assert.deepEqual(
          starts.map((start) => ({ steps: start.steps, hasPage: !!start.page })),
          [{ steps, hasPage: channel === 'state:redo' }],
          `${channel}, step ${index + 1}`,
        );
      }
      assert.ok(holdsOf() >= channels.length, 'each step was held');
    });
}
