import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { askedIn, begun, checksBegun, filesOf, OLD, PICTURE, REPAIR } from './fixtures/stop-checks-studio.mjs';
import { designRootOf } from './product-state.mjs';
import { shownProjectOf } from './shown-copy.mjs';
import { historyOf } from './states.mjs';

const OUTSIDE = 'assets/images/fremd.svg';
const PHASES = {
  checks: { text: 'Baue um.', reached: checksBegun },
  'a repair turn': { text: 'Baue Fragen.', reached: (studio) => studio.reached() },
};

for (const one of CASES)
  for (const cli of ['claude', 'codex'])
    for (const [phase, { text, reached }] of Object.entries(PHASES))
      test(`${one.id}, ${cli}: a stop during ${phase} drops all files of the message`, async (t) => {
        const studio = await begun(t, one, cli);
        const { folder, read } = studio;
        const isPicked = phase !== 'checks';
        await studio.send(text);
        await reached(studio);
        assert.equal(await read(OLD), isPicked ? 'repaired' : 'half');
        await studio.note();
        if (isPicked) await studio.pick(1);
        const adopted = isPicked && (await read('start/adopted.json'));
        await writeFile(join(folder, OUTSIDE), PICTURE);
        const repairs = async () => (await studio.chats()).filter((sent) => REPAIR.test(sent.text)).length;
        const repairsBefore = await repairs();

        const result = await studio.call('chat:stop');
        assert.equal(result.isStopped, true, JSON.stringify(result));
        assert.equal(result.text, text);
        const at = studio.events.length;
        studio.looks.end.resolve();
        await delay(300);
        await studio.idle();
        const now = await filesOf(folder);
        assert.equal(now[join(folder, OUTSIDE)], PICTURE, 'the edit from outside');
        assert.equal((await readdir(join(folder, 'comments'))).length, 1, 'the comment');
        assert.equal(now[join(folder, OLD)], PICTURE);
        for (const gone of ['elements/neues', 'elements/weiteres', 'pages/start/layouts-round-2'])
          assert.deepEqual(await readdir(join(folder, gone), { recursive: true }).catch(() => []), [], gone);
        if (isPicked) assert.equal(now[join(folder, 'start/adopted.json')], adopted, 'the pick');
        else {
          delete now[join(folder, OUTSIDE)];
          assert.deepEqual(now, studio.before);
          const late = studio.events.slice(at).filter(({ type }) => ['error', 'text', 'questions'].includes(type));
          assert.deepEqual(late, []);
          assert.ok(!(await read('start/chat.json')).slice(-400).includes('Baue'));
        }
        assert.deepEqual(
          studio.events.filter(({ type }) => type === 'error'),
          [],
        );
        assert.equal(await repairs(), repairsBefore, 'no late repair turn');

        await studio.send('Und jetzt?');
        await until(
          async () => (await studio.chats()).some((sent) => sent.text.includes('Und jetzt?')),
          'the next message',
        );
        await studio.idle();
        const told = (await studio.chats()).map((sent) => sent.text).join('\n');
        assert.ok(told.includes('Studio hat den Stand gewechselt.') && told.includes('elements/neues'), told);
        assert.ok(!(await historyOf(studio.dir)).states.some(({ ids }) => ids.includes(result.ids[0])));
        assert.deepEqual(await studio.call('chat:stop'), { isStopped: false, isRefused: false }, 'landed');
      });

for (const one of CASES)
  test(`${one.id}: a pick and a comment made while a command of the agent runs stay`, async (t) => {
    const studio = await begun(t, one, 'codex');
    await studio.send('Befehl.');
    await studio.reached();
    await studio.note();
    await studio.pick(1);
    const picked = await filesOf(studio.folder);
    assert.ok(Object.keys(picked).some((path) => path.endsWith('start/adopted.json')));

    assert.equal((await studio.call('chat:stop')).isStopped, true);
    await studio.idle();
    assert.equal((await readdir(join(studio.folder, 'comments'))).length, 1);
    assert.deepEqual(await filesOf(studio.folder), { ...picked, [join(studio.folder, OLD)]: PICTURE });
  });

for (const [at, cli] of ['claude', 'codex'].entries())
  test(`${cli}: a message that waits behind a repair turn goes out after a stop`, async (t) => {
    const studio = await begun(t, CASES[at], cli);
    await studio.send('Baue Fragen.');
    await studio.reached();
    const waiting = studio.call('chat:send', { text: 'Danach.', step: 'startseite', messageId: 'zwei' });
    await until(() => studio.events.some(({ type, ids }) => type === 'waiting' && ids.includes('zwei')), 'the wait');
    const result = await studio.call('chat:stop');
    assert.equal(result.isStopped, true, JSON.stringify(result));
    assert.equal(result.text, 'Baue Fragen.');
    await waiting;
    await until(async () => (await studio.chats()).some(({ text }) => text.includes('Danach.')), 'the waiting message');
    await studio.idle();
    assert.equal(await studio.read(OLD), PICTURE);
  });

for (const [at, cli] of ['claude', 'codex'].entries())
  test(`${cli}: a message for another step sent during the checks goes out after a stop`, async (t) => {
    const studio = await begun(t, CASES[at], cli);
    await studio.send('Baue um.');
    await until(() => studio.looks.begun > 0, 'the checks');
    const waiting = studio.call('chat:send', { text: 'Woanders.', step: 'logo', messageId: 'zwei' });
    const result = await studio.call('chat:stop');
    assert.equal(result.isStopped, true, JSON.stringify(result));
    studio.looks.end.resolve();
    await waiting;
    await until(async () => (await studio.chats()).some(({ text }) => text.includes('Woanders.')), 'the message');
    await studio.idle();
    assert.equal(await studio.read(OLD), PICTURE);
  });

for (const one of CASES)
  for (const cli of ['claude', 'codex'])
    test(`${one.id}, ${cli}: questions of the message before a stopped one are asked once its checks end`, async (t) => {
      const studio = await begun(t, one, cli);
      await studio.send('Baue und Frag mich.');
      await until(() => studio.looks.begun > 0, 'the checks of the first message');
      await studio.call('chat:send', { text: 'Nachtrag läuft.', step: 'startseite', messageId: 'zwei' });
      await studio.reached();
      assert.equal(askedIn(studio).length, 0);
      const result = await studio.call('chat:stop', { messageId: 'zwei' });
      assert.equal(result.isStopped, true, JSON.stringify(result));
      studio.looks.end.resolve();
      await studio.idle();
      assert.equal(askedIn(studio).length, 1, 'the card after the checks');
      assert.match(await studio.read('start/chat.json'), /Welcher Ton passt/u);
    });

for (const one of CASES)
  for (const cli of ['claude', 'codex'])
    test(`${one.id}, ${cli}: after a stop the message before it can be stopped while its checks run again`, async (t) => {
      const studio = await begun(t, one, cli);
      const before = await filesOf(studio.folder);
      const sent = studio.call('chat:send', { text: 'Baue.', step: 'startseite', messageId: 'eins' });
      await until(() => studio.looks.begun > 0, 'the checks of the first message');
      await sent;
      await studio.call('chat:send', { text: 'Nachtrag läuft.', step: 'startseite', messageId: 'zwei' });
      await studio.reached();
      let showing = null;
      const { events } = studio;
      events.push = (event) => {
        if (event.type === 'taken-back') showing ??= studio.call('page:show', { pageId: 'start' });

        return Array.prototype.push.call(events, event);
      };
      assert.equal((await studio.call('chat:stop', { messageId: 'zwei' })).isStopped, true);
      await showing;
      const mark = studio.events.findLast(({ type }) => type === 'delivered');
      assert.deepEqual(mark.ids, ['eins'], 'the window hears what still runs');
      const shown = join(designRootOf(shownProjectOf(studio.userData, studio.project)), 'tomflix');
      assert.equal(await readFile(join(shown, OLD), 'utf8'), PICTURE, 'the person sees no unlanded work');
      assert.equal(existsSync(join(shown, 'elements/neues')), false);
      const result = await studio.call('chat:stop', { messageId: 'eins' });
      assert.deepEqual([result.isStopped, result.text, result.ids], [true, 'Baue.', ['eins']]);
      studio.looks.end.resolve();
      await studio.idle();
      assert.deepEqual(await filesOf(studio.folder), before);
    });
