import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { begun, pageFilesOf } from './fixtures/state-steps-studio.mjs';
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

  test(`${one.id}: undo that takes the shown page away opens the changed page at once when Studio reads during it`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickPage();
    await until(studio.isNamed, 'the names');
    await studio.turn('seite', pageFilesOf('team', one.further));
    await studio.turn('dazu', {
      ...pageFilesOf('neu', one.further),
      'pages/team/content.html': one.further.replace('<h1>', '<h1>Dazu '),
    });
    await studio.call('page:show', { pageId: 'neu' });
    await studio.settled();
    const holdsOf = holds['the history is being written'](t, studio);
    studio.events.length = 0;
    await studio.call('state:undo');
    await delay(1000);
    const pageIds = studio.events.filter(({ type }) => type === 'start').map(({ pageId }) => pageId);
    assert.deepEqual(pageIds, ['team']);
    assert.ok(holdsOf() >= 1, 'the step was held');
  });

  test(`${one.id}: a page opened while undo chooses its page never shows what it was before`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickPage();
    await until(studio.isNamed, 'the names');
    await studio.turn('seite', pageFilesOf('team', one.further));
    await studio.turn('anders', { 'pages/team/content.html': one.further.replace('<h1>', '<h1>Anders ') });
    for (const pageId of ['start', 'team', 'start']) {
      await studio.call('page:show', { pageId });
      await studio.settled();
    }
    const holdsOf = held(
      t,
      'rename',
      async (from, to) =>
        String(to) === join(studio.dir, 'history.json') && !!JSON.parse(await fs.readFile(from, 'utf8')).aim,
    );
    studio.events.length = 0;
    const step = studio.call('state:undo');
    await until(() => holdsOf() === 1, 'the step');
    await studio.call('page:show', { pageId: 'team' });
    await step;
    await delay(1000);
    const starts = studio.events.filter(({ type }) => type === 'start');
    assert.deepEqual(
      starts.map(({ pageId, steps }) => ({ pageId, redo: steps.redo })),
      [{ pageId: 'team', redo: true }],
    );
  });
}
