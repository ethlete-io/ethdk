import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, until } from './fixtures/names-turn-studio.mjs';
import { begun, editOutside } from './fixtures/state-steps-studio.mjs';

/** Each keeping of a state in `dir` runs `first` before it begins. Returns how many began. */
const keepAfter = (t, dir, first) => {
  const { mkdir } = fs;
  let count = 0;
  fs.mkdir = async (path, ...more) => {
    if (String(path) === join(dir, 'contents')) {
      count++;
      await first();
    }

    return mkdir(path, ...more);
  };
  syncBuiltinESMExports();
  t.after(() => {
    fs.mkdir = mkdir;
    syncBuiltinESMExports();
  });

  return () => count;
};

/** A message whose agent has written into the page and waits for `chat` to end its turn. */
const begunWork = async (studio) => {
  await studio.settled();
  await studio.close('chat');
  const asked = (await studio.chats()).length;
  await studio.call('chat:send', { text: 'Bitte ändern.', step: 'startseite', messageId: 'eins' });
  await until(async () => (await studio.chats()).length > asked, 'the turn');
  const page = join(studio.folder, 'pages/start/layouts-round-1/seite.html');
  await fs.writeFile(page, (await fs.readFile(page, 'utf8')).replace('</h', ' neu</h'));
  studio.events.length = 0;
};
for (const one of CASES)
  test(`${one.id}: an edit from outside as soon as the work of the agent can be undone is a step of its own`, async (t) => {
    const studio = await begun(t, one);
    const before = await studio.settled();
    await begunWork(studio);
    const keeps = keepAfter(t, studio.dir, () => delay(1000));
    await studio.open('chat');
    await until(() => studio.events.some(({ steps }) => steps?.undo), 'the undo button');
    await editOutside(studio.folder);
    await studio.idle();
    assert.ok(keeps() > 0, 'the keeping was held');
    await studio.call('state:undo');
    const worked = await studio.settled();
    assert.equal('assets/images/fremd.svg' in worked, false, 'the edit is taken back');
    assert.notDeepEqual(worked, before, 'the work of the agent stays');
    assert.deepEqual(await studio.call('state:undo'), { undo: false, redo: true });
    assert.deepEqual(await studio.settled(), before);
  });

for (const one of CASES)
  test(`${one.id}: a message sent and stopped while the work before it is kept ends, and the next one goes out`, async (t) => {
    const studio = await begun(t, one);
    await begunWork(studio);
    const held = Promise.withResolvers();
    const keeps = keepAfter(t, studio.dir, () => held.promise);
    await studio.open('chat');
    await until(() => keeps() > 0, 'the keeping');
    await studio.close('chat');
    const sent = studio.call('chat:send', { text: 'Danach.', step: 'startseite', messageId: 'zwei' });
    const stopped = studio.call('chat:stop', { messageId: 'zwei' });
    await delay(200);
    held.resolve();
    await Promise.all([sent, stopped]);
    await studio.open('chat');
    await studio.idle();
    await studio.call('chat:send', { text: 'Zuletzt.', step: 'startseite', messageId: 'drei' });
    await until(async () => (await studio.chats()).some(({ text }) => text.includes('Zuletzt.')), 'the next message');
    await studio.idle();
  });

for (const one of CASES)
  test(`${one.id}: no step is offered while the work is kept, and an undo called then takes all of it back`, async (t) => {
    const studio = await begun(t, one);
    const before = await studio.settled();
    await begunWork(studio);
    const held = Promise.withResolvers();
    const keeps = keepAfter(t, studio.dir, () => held.promise);
    await studio.open('chat');
    await until(() => keeps() > 0, 'the keeping');
    await until(() => studio.events.findLast(({ type }) => type === 'busy')?.busy === false, 'the free chat');
    const { steps } = studio.events.findLast((event) => event.steps);
    const undone = studio.call('state:undo');
    held.resolve();
    assert.deepEqual(steps, { undo: false, redo: false });
    assert.deepEqual(await undone, { undo: false, redo: true });
    assert.deepEqual(await studio.settled(), before);
  });

for (const one of CASES)
  test(`${one.id}: the steps stay offered while a turn that changed nothing is kept, and a click then goes to the right state`, async (t) => {
    const studio = await begun(t, one);
    const stands = [await studio.settled()];
    for (const id of ['b', 'a']) {
      await studio.pickType(id);
      stands.push(await studio.settled());
    }
    for (const [direction, at] of [
      ['undo', 0],
      ['redo', 2],
    ]) {
      await studio.close('chat');
      const asked = (await studio.chats()).length;
      await studio.call('chat:send', { text: 'Was meinst du?', step: 'startseite', messageId: direction });
      await until(async () => (await studio.chats()).length > asked, 'the turn');
      await studio.call(`state:${direction}`);
      assert.deepEqual(await studio.settled(), stands[1]);
      const held = Promise.withResolvers();
      const keeps = keepAfter(t, studio.dir, () => held.promise);
      const told = () =>
        studio.events.filter(({ steps }) => steps).map(({ steps: { undo, redo } }) => ({ undo, redo }));
      await until(() => told().at(-1)?.undo && told().at(-1).redo, 'both steps are offered');
      const known = told().length;
      await studio.open('chat');
      await until(() => keeps() > 0, 'the keeping');
      await until(() => studio.events.findLast(({ type }) => type === 'busy')?.busy === false, 'the free chat');
      const offered = told().slice(known - 1);
      const clicked = studio.call(`state:${direction}`);
      held.resolve();
      await clicked;
      for (const steps of offered) assert.deepEqual(steps, { undo: true, redo: true });
      assert.deepEqual(await studio.settled(), stands[at]);
    }
  });

test('Studio closes while the work of the agent is kept', async (t) => {
  const studio = await begun(t, CASES[0]);
  await begunWork(studio);
  const keeps = keepAfter(t, studio.dir, () => delay(500));
  await studio.open('chat');
  await until(() => keeps() > 0, 'the keeping');
  await studio.closed();
});

for (const one of CASES)
  test(`${one.id}: work that cannot be kept shows all the same`, async (t) => {
    const studio = await begun(t, one);
    await begunWork(studio);
    const keeps = keepAfter(t, studio.dir, () => Promise.reject(new Error('no space')));
    await studio.open('chat');
    await studio.idle();
    assert.ok(keeps() > 0, 'the keeping failed');
    assert.ok(
      studio.events.some(({ type, text }) => type === 'text' && text === 'Gut.'),
      'the answer',
    );
    const page = 'pages/start/layouts-round-1/seite.html';
    await until(async () => (await studio.shown())[page] === (await studio.settled())[page], 'the page');
    await until(() => studio.events.findLast(({ steps }) => steps).steps.undo, 'the undo button');
  });
