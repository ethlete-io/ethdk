import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { begun } from './fixtures/state-steps-studio.mjs';

const CONTENT = 'pages/team/content.html';
const furtherOf = ({ further }, name) => ({
  'page.json': JSON.stringify({ free: true, split: true, name }),
  'content.html': further,
  'content.css': '',
});

for (const one of CASES)
  test(`${one.id}: undo, redo and the way back show the page that changed, not the one the message was sent on`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickPage();
    await until(studio.isNamed, 'the names');
    const turn = async (messageId, files) => {
      await studio.close('chat');
      const asked = (await studio.chats()).length;
      await studio.call('chat:send', { text: 'Bitte ändern.', step: 'startseite', messageId });
      await until(async () => (await studio.chats()).length > asked, 'the turn');
      studio.events.length = 0;
      for (const [path, text] of Object.entries(files)) {
        await fs.mkdir(join(studio.folder, path, '..'), { recursive: true });
        await fs.writeFile(join(studio.folder, path), text);
      }
      await studio.open('chat');
      await studio.idle();
      await studio.settled();
    };
    const pagesAfter = async (act) => {
      studio.events.length = 0;
      await act();
      await studio.settled();

      return [...new Set(studio.events.filter(({ type }) => type === 'start').map(({ pageId }) => pageId))];
    };
    const show = (pageId) => studio.call('page:show', { pageId });
    const pages = ['team', 'weitere'].flatMap((id) =>
      Object.entries(furtherOf(one, id)).map(([file, text]) => [`pages/${id}/${file}`, text]),
    );
    await turn('seiten', Object.fromEntries(pages));
    await show('start');
    await turn('eins', { [CONTENT]: one.further.replace('<h1>', '<h1>Neu ') });
    const first = (await studio.history()).current;
    await turn('zwei', { [CONTENT]: one.further.replace('<h1>', '<h1>Anders ') });

    await show('weitere');
    assert.deepEqual(await pagesAfter(() => studio.call('state:undo')), ['team'], 'undo');
    await show('weitere');
    assert.deepEqual(await pagesAfter(() => studio.call('state:redo')), ['team'], 'redo');
    await show('weitere');
    assert.deepEqual(await pagesAfter(() => studio.call('state:go', { state: first })), ['team'], 'the way back');

    const part = (await studio.ids()).elements.find((id) => id !== 'neuer-bereich');
    const css = `elements/${part}/${part}.css`;
    await turn('teil', { [css]: ':host { padding: 9px; }' });
    await show('start');
    assert.deepEqual(await pagesAfter(() => studio.call('state:undo')), ['start'], 'the shown page places the part');

    await turn('farbe', { 'assets/images/dazu.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>\n' });
    await show('weitere');
    assert.deepEqual(
      (await pagesAfter(() => studio.call('state:undo'))).filter((id) => id !== 'weitere'),
      [],
      'nothing on a page changed',
    );

    const spacing = 'foundations/spacing/spacing.css';
    const spaces = await fs.readFile(join(studio.folder, spacing), 'utf8');
    const changesOfFoundations = {
      written: () => turn('abstand', { [spacing]: `${spaces}\n:root { --space-5: 1px; }\n` }),
      picked: () => studio.pickType(),
    };
    for (const [how, change] of Object.entries(changesOfFoundations)) {
      await change();
      await show('weitere');
      const others = (await pagesAfter(() => studio.call('state:undo'))).filter((id) => id !== 'weitere');
      assert.deepEqual(others, [], `a foundation ${how} is no change of a page`);
    }

    const added = Object.entries(furtherOf(one, 'neu')).map(([file, text]) => [`pages/neu/${file}`, text]);
    await turn('dazu', { ...Object.fromEntries(added), [CONTENT]: one.further.replace('<h1>', '<h1>Dazu ') });
    await show('neu');
    assert.deepEqual(await pagesAfter(() => studio.call('state:undo')), ['team'], 'the shown page is gone');

    await turn('allein', Object.fromEntries(added));
    await show('neu');
    assert.deepEqual(await pagesAfter(() => studio.call('state:undo')), ['start'], 'no page left that changed');
  });
