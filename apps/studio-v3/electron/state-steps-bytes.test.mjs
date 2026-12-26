import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { begun, editOutside, fixture, layoutRound } from './fixtures/state-steps-studio.mjs';

const TEXT_FILE = 'foundations/typography/typography.json';

for (const one of CASES) {
  test(`${one.id}: two steps back and two forward over a foundation, a page and an edit from outside give the same bytes, also after a restart between them`, async (t) => {
    const studio = await begun(t, one);
    const none = await studio.settled();
    await studio.pickType();
    const typed = await studio.settled();
    const fonts = Object.keys(typed).filter((path) => path.endsWith('.woff2') && !(path in none));
    assert.ok(fonts.length, 'the pick brings fonts');
    await studio.pickPage();
    await until(studio.isNamed, 'the names');
    const paged = await studio.settled();
    await editOutside(studio.folder);
    const edited = await studio.settled();

    for (const restarts of [false, true]) {
      assert.deepEqual(await studio.call('state:undo'), { undo: true, redo: true });
      assert.deepEqual(await studio.settled(), paged);
      assert.deepEqual(await studio.call('state:undo'), { undo: true, redo: true });
      assert.deepEqual(await studio.settled(), typed);
      if (restarts) await studio.restart();
      assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: true });
      assert.deepEqual(await studio.settled(), paged);
      if (restarts) await studio.restart();
      assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: false });
      assert.deepEqual(await studio.settled(), edited);
      assert.deepEqual(await studio.shown(), edited);
    }
    for (let step = 0; step < 3; step++) await studio.call('state:undo');
    assert.deepEqual(await studio.settled(), none);
    assert.deepEqual(await studio.call('state:undo'), { undo: false, redo: true });
  });

  test(`${one.id}: after a pick, a logo round and the way back, a second pick finds no round of the way left`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickType();
    const round = join(studio.folder, 'start/logo-round-1.json');
    copyFileSync(fixture('logo-round-1.json'), round);
    await studio.settled();
    await studio.call('state:undo');
    await studio.call('state:undo');
    await assert.rejects(fs.access(round));
    await studio.pickType('b');
    const files = Object.keys(await studio.settled());
    assert.deepEqual(
      files.filter((path) => path.includes('logo-round-1.json')),
      [],
    );
    assert.equal((await studio.history()).redo, null);
    assert.equal((await studio.history()).states.length, 4);
    assert.equal(JSON.parse(await fs.readFile(join(studio.folder, TEXT_FILE), 'utf8')).id, 'b');
  });

  test(`${one.id}: a further page and a replaced page are taken back and come again`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickPage();
    await until(studio.isNamed, 'the names');
    await layoutRound(studio.folder, 'team', 1, one.further, { name: 'Team' });
    await studio.untilShown('team', 1);
    await studio.call('chat:send', { text: 'Weiter.', step: 'startseite' });
    await studio.idle();
    const first = await studio.settled();
    const unnamed = (await studio.ids()).components.find((name) => name.startsWith('baustein'));
    await studio.answer({ [`components/${unnamed}`]: 'Zweiter Name' });
    await studio.call('page:show', { pageId: 'team' });
    await studio.pickPage(1, { pageId: 'team' });
    await until(async () => (await studio.ids()).components.includes('zweiter-name'), 'the names of the page');
    const further = await studio.settled();
    assert.ok('pages/team/content.html' in further);
    await layoutRound(studio.folder, 'start', 2, one.further);
    await studio.untilShown('start', 2);
    const written = join(studio.folder, 'pages/start/layouts-round-2/seite.component.ts');
    await until(() => existsSync(written), 'the file Studio writes for the round');
    await studio.settled();
    await studio.call('chat:send', { text: 'Neu.', step: 'startseite' });
    await studio.idle();
    const offered = await studio.settled();
    await studio.call('page:show', { pageId: 'start' });
    await studio.pickPage(2);
    const replaced = await studio.settled();
    assert.notEqual(replaced['pages/start/page.html'], offered['pages/start/page.html']);

    await studio.call('state:undo');
    assert.deepEqual(await studio.settled(), offered);
    await studio.call('state:undo');
    assert.deepEqual(await studio.settled(), further);
    await studio.call('state:undo');
    assert.deepEqual(await studio.settled(), first);
    for (const files of [further, offered, replaced]) {
      await studio.call('state:redo');
      assert.deepEqual(await studio.settled(), files);
    }
  });
}
