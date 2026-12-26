import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { test } from 'node:test';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { begun } from './fixtures/state-steps-studio.mjs';
import { JOURNAL } from './start-page-replace.mjs';

const stopAt = (t, isHere) => {
  const names = ['rename', 'rm', 'writeFile', 'mkdir', 'open', 'utimes', 'copyFile', 'cp'];
  const real = Object.fromEntries(names.map((name) => [name, fs[name]]));
  let isDead = false;
  for (const name of names)
    fs[name] = async (...args) => {
      if (isDead) throw new Error('Studio ist beendet');
      const result = await real[name](...args);
      if (isHere(name, args)) isDead = true;

      return result;
    };
  syncBuiltinESMExports();
  const lift = () => {
    Object.assign(fs, real);
    syncBuiltinESMExports();

    return isDead;
  };
  t.after(lift);

  return lift;
};

for (const one of CASES) {
  const stops = {
    'before the files':
      () =>
      (name, [, to]) =>
        name === 'rename' && String(to).endsWith('history.json'),
    'in the middle of the files': (channel) => {
      const [write, stop] = channel === 'state:redo' ? ['rename', 3] : ['rm', 1];
      let written = 0;

      return (name, [from, to]) =>
        name === write &&
        /design\/tomflix\/(?:elements|components|pages)\//u.test(String(name === 'rename' ? to : from)) &&
        ++written === stop;
    },
    'after the files':
      () =>
      (name, [path]) =>
        name === 'rm' && String(path).endsWith(JOURNAL),
  };
  for (const [where, stopOf] of Object.entries(stops))
    test(`${one.id}: a step that stops ${where} is finished at the next start`, async (t) => {
      const studio = await begun(t, one);
      await studio.pickType();
      const typed = await studio.settled();
      await studio.pickPage();
      await until(studio.isNamed, 'the names');
      const paged = await studio.settled();
      for (const [channel, target] of [
        ['state:undo', typed],
        ['state:redo', paged],
      ]) {
        const { [channel.split(':')[1]]: id } = await studio.history();
        const lift = stopAt(t, stopOf(channel));
        await assert.rejects(studio.call(channel));
        assert.ok(lift(), `${channel} came to the stop`);
        assert.notEqual((await studio.history()).current, id);
        await studio.restart();
        assert.deepEqual(await studio.settled(), target);
        const { current, states } = await studio.history();
        assert.deepEqual([current, states.length], [id, 3]);
      }
      assert.deepEqual(await studio.call('state:undo'), { undo: true, redo: true });
    });
}
