import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { begun, heldCheck, layoutRound } from './fixtures/state-steps-studio.mjs';
import { IMAGES_FILE } from './images.mjs';
import { PASTED_DIR } from './pasted-use.mjs';

const TEXT_FILE = 'foundations/typography/typography.json';

for (const one of CASES) {
  test(`${one.id}: a pick taken back and brought again while its names are open is named at the next opening`, async (t) => {
    const studio = await begun(t, one, { isOpen: false });
    await studio.open('chat');
    await studio.pickPage();
    await until(async () => (await studio.asked()).length === 1, 'the question');
    await studio.call('state:undo');
    await studio.call('state:redo');
    await studio.open('names');
    await delay(800);
    assert.equal((await studio.ids()).components.includes('neuer-name'), false);
    await studio.restart();
    await until(async () => (await studio.ids()).components.includes('neuer-name'), 'the names after the opening');
  });

  test(`${one.id}: a pasted picture the work uses goes and comes with that work, in one step`, async (t) => {
    const picture = '1b0c1a52-0f0e-4a51-9b55-0a6f3f0c1d01';
    const studio = await begun(t, one, {
      add: async (folder) => {
        await fs.mkdir(join(folder, PASTED_DIR), { recursive: true });
        await fs.writeFile(join(folder, PASTED_DIR, `${picture}.png`), 'Bild');
        await fs.mkdir(join(folder, 'assets/images'), { recursive: true });
        await fs.writeFile(join(folder, 'assets/images/eigen.png'), 'Eigen');
        await fs.writeFile(
          join(folder, IMAGES_FILE),
          JSON.stringify({ images: { eigen: { file: 'images/eigen.png' } } }),
        );
      },
    });
    const before = await studio.settled();
    await studio.close('chat');
    const asked = (await studio.chats()).length;
    await studio.call('chat:send', { text: 'Bitte ändern.', step: 'startseite' });
    await until(async () => (await studio.chats()).length > asked, 'the turn');
    studio.events.length = 0;
    await layoutRound(
      studio.folder,
      'start',
      2,
      `<main><section data-section="neu" data-name="Neu"><img src="assets/images/${picture}.png" alt="" /></section></main>`,
    );
    await studio.open('chat');
    await studio.idle();
    const after = await studio.settled();
    assert.ok(`assets/images/${picture}.png` in after, 'the picture is one of the product');
    assert.deepEqual(
      (await studio.history()).states.map(({ isOutside }) => isOutside),
      [false, false],
    );
    for (let round = 0; round < 2; round++) {
      assert.deepEqual(await studio.call('state:undo'), { undo: false, redo: true });
      assert.deepEqual(await studio.settled(), before);
      await studio.call('page:show', { pageId: 'start' });
      assert.deepEqual(await studio.settled(), before);
      assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: false });
      assert.deepEqual(await studio.settled(), after);
    }
    assert.equal((await studio.history()).states.length, 2);
  });

  test(`${one.id}: two picks right after each other are two states, none of them from outside`, async (t) => {
    const studio = await begun(t, one);
    await Promise.all(
      ['a', 'b'].map((id) => studio.call('option:adopt', { step: 'schrift', round: 1, id, text: 'Schrift gewählt.' })),
    );
    await studio.settled();
    assert.deepEqual(
      (await studio.history()).states.map(({ isOutside, ids }) => [isOutside, ids.length]),
      [
        [false, 0],
        [false, 1],
        [false, 1],
      ],
    );
  });

  test(`${one.id}: while an agent works, a step goes both ways and again after its end`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickType();
    await studio.pickType('b');
    await studio.call('state:undo');
    await studio.close('chat');
    const asked = (await studio.chats()).length;
    await studio.call('chat:send', { text: 'Bitte ändern.', step: 'startseite' });
    await until(async () => (await studio.chats()).length > asked, 'the turn');
    const [files, history] = [await studio.settled(), await studio.history()];
    assert.ok(history.undo && history.redo);
    assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: false });
    assert.notDeepEqual(await studio.settled(), files);
    assert.deepEqual(await studio.call('state:undo'), { undo: true, redo: true });
    assert.deepEqual(await studio.settled(), files);
    assert.equal((await studio.history()).current, history.current);
    await studio.open('chat');
    await studio.idle();
    assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: false });
  });

  test(`${one.id}: a pick beside a turn is taken back at once; the round of the turn stays, a file it changed holds the step`, async (t) => {
    const studio = await begun(t, one);
    const before = await studio.history();
    await studio.close('chat');
    const asked = (await studio.chats()).length;
    await studio.call('chat:send', { text: 'Bitte ändern.', step: 'startseite' });
    await until(async () => (await studio.chats()).length > asked, 'the turn');
    const round = 'pages/start/layouts-round-2/seite.html';
    await layoutRound(
      studio.folder,
      'start',
      2,
      '<main><section data-section="neu" data-name="Neu">Neu</section></main>',
    );
    await studio.call('option:adopt', { step: 'schrift', round: 1, id: 'a', text: 'Schrift gewählt.' });
    const picked = await studio.settled();
    assert.equal((await studio.call('state:undo')).redo, true);
    const undone = await studio.settled();
    assert.equal(undone[round], picked[round]);
    assert.equal((await studio.history()).current, before.current);
    assert.notEqual(undone[TEXT_FILE], picked[TEXT_FILE]);
    await studio.call('state:redo');
    assert.deepEqual(await studio.settled(), picked);
    await fs.appendFile(join(studio.folder, TEXT_FILE), '\n');
    const held = await studio.settled();
    await assert.rejects(studio.call('state:undo'), /geht wieder, sobald der Agent fertig ist\./u);
    assert.deepEqual(await studio.settled(), held);
    assert.deepEqual(await studio.call('state:go', { state: (await studio.history()).current }), {
      undo: false,
      redo: false,
    });
    await studio.open('chat');
    await studio.idle();
  });

  test(`${one.id}: while only a check works, a step goes both ways`, async (t) => {
    const studio = await begun(t, one);
    await studio.pickType();
    await studio.pickType('b');
    await studio.call('state:undo');
    const [files, history] = [await studio.settled(), await studio.history()];
    const check = heldCheck(t, studio);
    studio.events.length = 0;
    await studio.call('chat:send', { text: 'Bitte ändern.', step: 'startseite' });
    await check.begun;
    assert.ok(studio.events.some(({ type, text }) => type === 'text' && text === 'Gut.'));
    assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: false });
    assert.notDeepEqual(await studio.settled(), files);
    assert.deepEqual(await studio.call('state:undo'), { undo: true, redo: true });
    assert.deepEqual(await studio.settled(), files);
    assert.equal((await studio.history()).current, history.current);
    check.release();
    await studio.idle();
    assert.deepEqual(await studio.call('state:redo'), { undo: true, redo: false });
  });

  test(`${one.id}: after new work the state of a message on the way left comes back whole, also after a restart`, async (t) => {
    const studio = await begun(t, one);
    const standOf = (id) => studio.events.findLast(({ type }) => type === 'stands')?.stands[id];
    const work = async (id, change) => {
      await studio.close('chat');
      const asked = (await studio.chats()).length;
      studio.events.length = 0;
      await studio.call('chat:send', { text: `Bitte ${id}.`, step: 'startseite', messageId: id });
      await until(async () => (await studio.chats()).length > asked, 'the turn');
      await change();
      await studio.open('chat');
      await studio.idle();
      await until(() => standOf(id), 'the state of the message');

      return studio.settled();
    };
    const page = join(studio.folder, 'pages/start/layouts-round-1/seite.html');
    const typography = join(studio.folder, TEXT_FILE);
    const rewrite = async (path, from, to) =>
      fs.writeFile(
        path,
        (await fs.readFile(path, 'utf8')).replace(from, () => to),
      );

    const first = await work('erste', () => rewrite(page, '</h', ' eins</h'));
    await studio.pickType();
    const second = await work('zweite', async () => {
      await rewrite(typography, /\s*$/u, '\n\n');
      await rewrite(page, ' eins</h', ' zwei</h');
      await fs.writeFile(join(studio.folder, 'assets/fonts/eigene.woff2'), Buffer.from([0, 1, 0xff, 0xfe, 0x80]));
    });
    const [{ state: toFirst }, second0] = ['erste', 'zweite'].map(standOf);
    assert.ok(toFirst);
    assert.deepEqual(second0, { state: null, undone: false });

    await studio.call('state:go', { state: toFirst });
    assert.deepEqual(await studio.settled(), first);
    const { state: toSecond } = standOf('zweite');
    assert.deepEqual(standOf('zweite'), { state: toSecond, undone: true });
    assert.deepEqual(standOf('erste'), { state: null, undone: false });

    const third = await work('dritte', () => rewrite(page, ' eins</h', ' drei</h'));
    assert.deepEqual(standOf('zweite'), { state: toSecond, undone: true });
    assert.deepEqual(standOf('erste'), { state: toFirst, undone: false });

    for (const restarts of [false, true]) {
      if (restarts) await studio.restart();
      studio.events.length = 0;
      await studio.call('state:go', { state: toSecond });
      assert.deepEqual(await studio.settled(), second);
      assert.deepEqual(await studio.shown(), second);
      assert.deepEqual(standOf('zweite'), { state: null, undone: false });
      const { state: toThird, undone } = standOf('dritte');
      assert.ok(toThird && undone);
      if (restarts) await studio.restart();
      await studio.call('state:go', { state: toThird });
      assert.deepEqual(await studio.settled(), third);
    }

    await studio.call('state:go', { state: toSecond });
    await work('frage', () => undefined);
    const told = async () => (await studio.chats()).at(-1).text.includes('Studio hat den Stand gewechselt.');
    assert.ok(await told(), 'the next message tells the way back');
    await work('danach', () => undefined);
    assert.ok(!(await told()), 'and only that one');
  });
}
