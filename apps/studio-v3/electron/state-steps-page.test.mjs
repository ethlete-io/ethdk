import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { begun, pageFilesOf } from './fixtures/state-steps-studio.mjs';

const CONTENT = 'pages/team/content.html';

for (const one of CASES)
  test(`${one.id}: undo, redo and the way back show the page that changed, not the one the message was sent on`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickPage();
    await until(studio.isNamed, 'the names');
    const pagesAfter = async (act) => {
      studio.events.length = 0;
      await act();
      await studio.settled();

      return [...new Set(studio.events.filter(({ type }) => type === 'start').map(({ pageId }) => pageId))];
    };
    const show = (pageId) => studio.call('page:show', { pageId });
    await studio.turn('seiten', { ...pageFilesOf('team', one.further), ...pageFilesOf('weitere', one.further) });
    await show('start');
    await studio.turn('eins', { [CONTENT]: one.further.replace('<h1>', '<h1>Neu ') });
    const first = (await studio.history()).current;
    await studio.turn('zwei', { [CONTENT]: one.further.replace('<h1>', '<h1>Anders ') });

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

    const added = pageFilesOf('neu', one.further);
    await studio.turn('dazu', { ...added, [CONTENT]: one.further.replace('<h1>', '<h1>Dazu ') });
    await show('neu');
    assert.deepEqual(await pagesAfter(() => studio.call('state:undo')), ['team'], 'the shown page is gone');

    await studio.turn('allein', added);
    await show('neu');
    assert.deepEqual(await pagesAfter(() => studio.call('state:undo')), ['start'], 'no page left that changed');
  });
