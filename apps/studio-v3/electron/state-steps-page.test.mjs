import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASE, until } from './fixtures/names-turn-studio.mjs';
import { begun, pageFilesOf } from './fixtures/state-steps-studio.mjs';
import { keepState } from './states.mjs';

const CONTENT = 'pages/team/content.html';

test('undo, redo and the way back show the page that changed, not the one the message was sent on', async (t) => {
  const studio = await begun(t, CASE);
  await studio.pickPage();
  await until(studio.isNamed, 'the names');
  const pagesAfter = async (act) => {
    studio.events.length = 0;
    await act();
    await studio.settled();

    return [...new Set(studio.events.filter(({ type }) => type === 'start').map(({ pageId }) => pageId))];
  };
  const show = (pageId) => studio.call('page:show', { pageId });
  await studio.turn('seiten', { ...pageFilesOf('team', CASE.further), ...pageFilesOf('weitere', CASE.further) });
  await show('start');
  await studio.turn('eins', { [CONTENT]: CASE.further.replace('<h1>', '<h1>Neu ') });
  const first = (await studio.history()).current;
  await studio.turn('zwei', { [CONTENT]: CASE.further.replace('<h1>', '<h1>Anders ') });

  await show('weitere');
  assert.deepEqual(await pagesAfter(() => studio.call('state:undo')), ['team'], 'undo');
  await show('weitere');
  assert.deepEqual(await pagesAfter(() => studio.call('state:redo')), ['team'], 'redo');
  await show('weitere');
  assert.deepEqual(await pagesAfter(() => studio.call('state:go', { state: first })), ['team'], 'the way back');

  const part = (await studio.ids()).elements.find((id) => id !== 'neuer-bereich');
  const css = `elements/${part}/${part}.css`;
  await studio.turn('teil', { [css]: ':host { padding: 9px; }' });
  await show('start');
  assert.deepEqual(await pagesAfter(() => studio.call('state:undo')), ['start'], 'the shown page places the part');

  await studio.turn('farbe', { 'assets/images/dazu.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>\n' });
  await show('weitere');
  assert.deepEqual(
    (await pagesAfter(() => studio.call('state:undo'))).filter((id) => id !== 'weitere'),
    [],
    'nothing on a page changed',
  );

  const spacing = 'foundations/spacing/spacing.css';
  const spaces = await fs.readFile(join(studio.folder, spacing), 'utf8');
  const changesOfFoundations = {
    written: () => studio.turn('abstand', { [spacing]: `${spaces}\n:root { --space-5: 1px; }\n` }),
    picked: () => studio.pickType(),
  };
  for (const [how, change] of Object.entries(changesOfFoundations)) {
    await change();
    await show('weitere');
    const others = (await pagesAfter(() => studio.call('state:undo'))).filter((id) => id !== 'weitere');
    assert.deepEqual(others, [], `a foundation ${how} is no change of a page`);
  }

  const added = pageFilesOf('neu', CASE.further);
  await studio.turn('dazu', { ...added, [CONTENT]: CASE.further.replace('<h1>', '<h1>Dazu ') });
  await show('neu');
  assert.deepEqual(await pagesAfter(() => studio.call('state:undo')), ['team'], 'the shown page is gone');

  await studio.turn('allein', added);
  await show('neu');
  assert.deepEqual(await pagesAfter(() => studio.call('state:undo')), ['start'], 'no page left that changed');
});

test('a page opens with the steps the window has while a state is still being kept', async (t) => {
  const studio = await begun(t, CASE);
  await studio.pickPage();
  await until(studio.isNamed, 'the names');
  await studio.turn('seiten', { ...pageFilesOf('team', CASE.further), ...pageFilesOf('weitere', CASE.further) });
  await studio.settled();
  await delay(1000);
  const { steps } = studio.events.findLast((event) => event.steps);
  assert.equal(steps.undo, true);

  const kept = Promise.withResolvers();
  const reached = Promise.withResolvers();
  const { rename } = fs;
  fs.rename = async (from, to) => {
    if (String(to) === join(studio.dir, 'history.json')) {
      reached.resolve();
      await kept.promise;
    }

    return rename(from, to);
  };
  syncBuiltinESMExports();
  t.after(() => {
    kept.resolve();
    fs.rename = rename;
    syncBuiltinESMExports();
  });
  const keeping = keepState(studio.dir, studio.folder, { ids: ['spaet'] });
  await reached.promise;
  studio.events.length = 0;
  const opened = studio.call('page:show', { pageId: 'weitere' }).then(() => 'opened');
  const result = await Promise.race([opened, delay(10_000, 'waits', { ref: false })]);
  const starts = studio.events.filter(({ type }) => type === 'start');
  kept.resolve();
  await Promise.all([keeping, opened]);
  await studio.settled();

  assert.equal(result, 'opened');
  assert.deepEqual(
    starts.map((start) => ({ pageId: start.pageId, steps: start.steps })),
    [{ pageId: 'weitere', steps }],
  );
});
