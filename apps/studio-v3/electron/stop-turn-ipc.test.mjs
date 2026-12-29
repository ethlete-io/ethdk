import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync, rmSync, symlinkSync } from 'node:fs';
import { mkdir, readdir, readFile, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setImmediate as polled, setTimeout as delay } from 'node:timers/promises';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { productWritesSettled } from './queue.mjs';
import { historyOf, statesDirOf } from './states.mjs';

const OLD = 'assets/images/alt.svg';
const DRAWINGS = 'pages/start/page.drawings.html';
const DRAWN = '<page data-drawing="Offen"></page>\n';
const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg"/>\n';
const FAKE = (cli, dir, folder) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const { dir, folder, cli } = ${JSON.stringify({ dir, folder, cli })};
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
const write = (name, text) => {
  fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
  fs.writeFileSync(path.join(folder, name), text);
};
const existing = path.join(folder, 'assets/images/alt.svg');
let isBuilding = false;
process.on('SIGTERM', () => setTimeout(() => {
  if (isBuilding) write('assets/images/alt.svg', 'late');
  process.exit(0);
}, 300));
const claudeWrites = (id, name, text) => {
  line({ type: 'assistant', message: { id: 'm' + id, content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: path.join(folder, name), content: text } }] } });
  write(name, text);
  line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
};
const codexItem = (item, act) => {
  line({ type: 'item.started', item });
  act();
  line({ type: 'item.completed', item: { ...item, status: 'completed', exit_code: 0 } });
};
const act = (text) => {
  fs.appendFileSync(path.join(dir, 'log.jsonl'), JSON.stringify({ kind: 'chat', text }) + '\\n');
  if (cli === 'codex') line({ type: 'thread.started', thread_id: 'thread-1' });
  // Codex gets the agent prompt with the message, and the prompt quotes „Baue, was …“.
  isBuilding = /Baue(?!, was)/u.test(text);
  if (isBuilding) {
    while (fs.existsSync(path.join(dir, 'hold'))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    if (cli === 'claude') {
      claudeWrites('w1', 'assets/images/alt.svg', 'half');
      claudeWrites('w2', 'elements/neues/element.html', 'half');
      claudeWrites('w3', 'pages/start/page.drawings.html', 'half');
    } else {
      codexItem({ id: 'c1', type: 'command_execution', command: 'x' }, () => write('elements/neues/element.html', 'half'));
      codexItem({ id: 'c2', type: 'file_change', changes: [{ path: existing, kind: 'update' }] }, () => write('assets/images/alt.svg', 'half'));
      codexItem({ id: 'c3', type: 'command_execution', command: 'y' }, () => write('pages/start/page.drawings.html', 'half'));
    }
    setTimeout(() => fs.writeFileSync(path.join(dir, 'built'), ''), 400);
    return;
  }
  if (cli === 'claude') {
    line({ type: 'assistant', message: { id: 'a' + Date.now(), content: [{ type: 'text', text: 'Gut.' }] } });
    line({ type: 'result', is_error: false, duration_ms: 1, result: 'Gut.' });
  } else {
    line({ type: 'item.completed', item: { id: 'i0', type: 'agent_message', text: 'Gut.' } });
    line({ type: 'turn.completed' });
    process.exit(0);
  }
};
let input = '';
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  if (cli === 'codex') return (input += chunk);
  for (const one of chunk.split('\\n').filter(Boolean)) act(JSON.stringify(JSON.parse(one).message.content));
}).on('end', () => cli === 'codex' && act(input));
setInterval(() => undefined, 1000);
`;

const begun = async (t, one, cli) => {
  const studio = await studioWith(t, {
    ...one,
    prepare: async (folder) => {
      await mkdir(join(folder, 'assets/images'), { recursive: true });
      await writeFile(join(folder, OLD), PICTURE);
      await writeFile(join(folder, DRAWINGS), DRAWN);
    },
  });
  await writeFile(join(studio.userData, 'bin', cli), FAKE(cli, studio.userData, studio.folder), { mode: 0o755 });
  await writeFile(join(studio.userData, 'studio-v3-agent.json'), JSON.stringify({ cli }));
  const dir = statesDirOf(studio.userData, studio.project, 'tomflix');
  await until(async () => (await historyOf(dir)).states.length === 1, 'the first state');
  await studio.untilShown('start', 1);
  const idle = async () => {
    await until(() => studio.events.findLast(({ type }) => type === 'busy')?.busy === false, 'the end of the work');
    await productWritesSettled();
  };
  const send = (text, more) => studio.call('chat:send', { text, step: 'startseite', ...more });
  await send('Hallo.');
  await idle();

  return {
    ...studio,
    dir,
    idle,
    send,
    built: () => until(() => existsSync(join(studio.userData, 'built')), 'the work'),
  };
};

for (const one of CASES)
  for (const cli of ['claude', 'codex']) {
    test(`${one.id}, ${cli}: a stop drops only what the agent wrote, and the next message says so`, async (t) => {
      const studio = await begun(t, one, cli);
      const read = (path) => readFile(join(studio.folder, path), 'utf8');
      const add = async (text) => {
        await studio.call('comment:add', {
          comment: { step: 'startseite', round: null, option: 'start', optionName: 'Startseite', x: 0.5, y: 0.5, text },
        });
        const names = await readdir(join(studio.folder, 'comments'));
        const comments = await Promise.all(names.map(async (name) => JSON.parse(await read(`comments/${name}`))));

        return comments.find((comment) => comment.text === text);
      };
      const sent = await add('Größer.');
      studio.events.length = 0;
      await studio.send('Baue um.', { commentIds: [sent.id] });
      await studio.built();
      const own = await add('Später.');
      await studio.pick(1);
      const picked = await read('start/adopted.json').catch(() => null);
      assert.ok(picked, 'the pick');
      await writeFile(join(studio.folder, 'assets/images/fremd.svg'), PICTURE);

      const result = await studio.call('chat:stop');
      assert.equal(result.isStopped, true, JSON.stringify(result));
      assert.equal(result.text, 'Baue um.');
      assert.deepEqual(result.commentIds, [sent.id]);
      assert.equal(await read(OLD), PICTURE, 'no work and no late write of the agent');
      assert.ok(!existsSync(join(studio.folder, 'elements/neues')));
      assert.equal(await read(DRAWINGS), DRAWN);
      assert.equal(await read('start/adopted.json').catch(() => null), picked);
      assert.ok(existsSync(join(studio.folder, 'assets/images/fremd.svg')), 'the edit from outside');
      for (const { id } of [sent, own]) assert.equal(JSON.parse(await read(`comments/${id}.json`)).sentAt, null);
      assert.ok(!(await read('start/chat.json')).includes('Baue um.'));
      assert.ok(
        !studio.events.some(({ type }) => type === 'error'),
        JSON.stringify(studio.events.filter(({ type }) => type === 'error')),
      );
      await studio.idle();

      await studio.send('Und jetzt?');
      await until(
        async () => (await studio.chats()).some(({ text }) => text.includes('Und jetzt?')),
        'the next message',
      );
      await studio.idle();
      const told = (await studio.chats()).map(({ text }) => text).join('\n');
      assert.ok(told.includes('Studio hat den Stand gewechselt.') && told.includes('elements/neues'), told);
      assert.ok(!(await historyOf(studio.dir)).states.some(({ ids }) => ids.includes(result.ids[0])));
      assert.deepEqual(await studio.call('chat:stop'), { isStopped: false, isRefused: false }, 'landed');
    });
  }

for (const one of CASES)
  for (const cli of ['claude', 'codex']) {
    test(`${one.id}, ${cli}: a waiting message is taken back whole or not at all`, async (t) => {
      const studio = await begun(t, one, cli);
      const read = (path) => readFile(join(studio.folder, path), 'utf8');
      const offered = (id) =>
        until(() => studio.events.some(({ type, ids }) => type === 'waiting' && ids.includes(id)), `the wait of ${id}`);
      const takeBack = (messageId) => studio.call('chat:take-back', { messageId });
      const picture = join(studio.userData, 'bild.png');
      await writeFile(picture, 'png');
      await studio.call('comment:add', {
        comment: {
          step: 'startseite',
          round: null,
          option: 'start',
          optionName: 'Startseite',
          x: 0.5,
          y: 0.5,
          text: 'Luft.',
        },
      });
      const [note] = await readdir(join(studio.folder, 'comments'));
      await studio.send('Baue um.', { messageId: 'eins' });
      await studio.built();
      await studio.send('Danach.', {
        messageId: 'zwei',
        commentIds: [note.replace('.json', '')],
        picked: [{ path: picture, name: 'bild.png', pasted: true }],
      });
      await studio.send('Zuletzt.', { messageId: 'drei' });
      await Promise.all(['zwei', 'drei'].map(offered));
      assert.notEqual(JSON.parse(await read(`comments/${note}`)).sentAt, null);

      const [taken, again] = await Promise.all([takeBack('zwei'), takeBack('zwei')]);
      assert.deepEqual([taken.isTaken, taken.text, again], [true, 'Danach.', { isTaken: false }]);
      assert.ok(taken.pictures.length === 1 && existsSync(taken.pictures[0].path), JSON.stringify(taken.pictures));
      assert.equal(JSON.parse(await read(`comments/${note}`)).sentAt, null, 'a draft again');
      const chat = await read('start/chat.json');
      assert.ok(!chat.includes('Danach.') && chat.includes('Zuletzt.') && chat.includes('Baue um.'));
      assert.equal(await read(OLD), 'half', 'the running work goes on');
      assert.deepEqual(await takeBack('eins'), { isTaken: false }, 'the agent has it');

      const elsewhere = studio.send('Woanders.', { messageId: 'vier', step: 'logo' });
      const behind = studio.send('Dahinter.', { messageId: 'fuenf' });
      await Promise.all(['vier', 'fuenf'].map(offered));
      assert.equal((await takeBack('fuenf')).text, 'Dahinter.');
      assert.equal((await takeBack('vier')).text, 'Woanders.');
      await Promise.all([elsewhere, behind]);

      assert.equal((await takeBack('drei')).isTaken, true);
      assert.equal((await studio.call('chat:stop', { messageId: 'eins' })).isStopped, true, 'nothing waits');
      await studio.idle();
      await studio.send('Und jetzt?', { messageId: 'sechs' });
      await studio.idle();
      assert.deepEqual(await takeBack('sechs'), { isTaken: false }, 'delivered');
      const heard = (await studio.chats()).map(({ text }) => text).join('\n');
      assert.ok(heard.includes('Und jetzt?'));
      for (const text of ['Danach.', 'Zuletzt.', 'Woanders.', 'Dahinter.']) assert.ok(!heard.includes(text), text);
      assert.ok(!studio.events.some(({ type }) => type === 'error'));
    });
  }

for (const one of CASES)
  for (const cli of ['claude', 'codex'])
    test(`${one.id}, ${cli}: a stop while messages wait ends only the running one, the others go out in order`, async (t) => {
      const studio = await begun(t, one, cli);
      await studio.send('Baue um.', { messageId: 'eins' });
      await studio.built();
      const heardOf = async () => (await studio.chats()).map(({ text }) => text);
      const waits = (id) =>
        until(() => studio.events.some(({ type, ids }) => type === 'waiting' && ids.includes(id)), `the wait of ${id}`);
      const waiting = [];
      for (const [id, text, step] of [
        ['zwei', 'Danach.', 'startseite'],
        ['drei', 'Zuletzt.', 'startseite'],
        ['vier', 'Woanders.', 'logo'],
      ]) {
        waiting.push(studio.send(text, { messageId: id, step }));
        await waits(id);
      }
      const before = (await heardOf()).length;

      const result = await studio.call('chat:stop', { messageId: 'eins' });
      assert.equal(result.isStopped, true, JSON.stringify(result));
      assert.equal(result.text, 'Baue um.');
      await Promise.all(waiting);
      await until(async () => (await heardOf()).some((text) => text.includes('Woanders.')), 'the last message');
      await studio.idle();
      assert.equal(await readFile(join(studio.folder, OLD), 'utf8'), PICTURE);
      assert.equal(existsSync(join(studio.folder, 'elements/neues/element.html')), false);
      const heard = (await heardOf()).slice(before);
      const placeOf = (text) => heard.findIndex((sent) => sent.includes(text));
      assert.ok(heard[0].includes('Studio hat den Stand gewechselt.') && heard[0].includes('Danach.'), heard[0]);
      assert.ok(
        placeOf('Danach.') < placeOf('Zuletzt.') && placeOf('Zuletzt.') < placeOf('Woanders.'),
        heard.join('\n'),
      );
      const log = await readFile(join(studio.folder, 'start/chat.json'), 'utf8');
      assert.ok(!log.includes('Baue um.') && ['Danach.', 'Zuletzt.', 'Woanders.'].every((text) => log.includes(text)));
      assert.ok(!studio.events.some(({ type }) => type === 'error'));
    });

const MAYBE_OUTDATED = 'Die Ansicht zeigt vielleicht nicht den neuesten Stand. Sie lädt mit der nächsten Änderung neu.';
const FOREIGN = 'assets/images/fremd.svg';
/** Starts work whose events all wait unread, as they do while Studio is busy; beside it stands a file from outside, older than the work. */
const workedUnread = async (studio) => {
  await writeFile(join(studio.userData, 'hold'), '');
  await studio.send('Baue um.');
  await until(async () => (await studio.chats()).some(({ text }) => text.includes('Baue um.')), 'the message');
  await writeFile(join(studio.folder, FOREIGN), PICTURE);
  const before = new Date(Date.now() - 5000);
  await utimes(join(studio.folder, FOREIGN), before, before);
  await delay(100);
  rmSync(join(studio.userData, 'hold'));
  while (!existsSync(join(studio.userData, 'built'))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
};
const assertTakenBack = async (studio) => {
  assert.ok(!existsSync(join(studio.folder, 'elements/neues')), 'a new file');
  assert.equal(await readFile(join(studio.folder, DRAWINGS), 'utf8'), DRAWN);
  assert.equal(await readFile(join(studio.folder, OLD), 'utf8'), PICTURE);
  assert.ok(existsSync(join(studio.folder, FOREIGN)), 'the edit from outside');
};

for (const one of CASES)
  for (const cli of ['claude', 'codex']) {
    test(`${one.id}, ${cli}: a stop takes back what the agent wrote while Studio was busy`, async (t) => {
      const studio = await begun(t, one, cli);
      await workedUnread(studio);
      await delay(1);
      await polled();
      await polled();
      assert.equal((await studio.call('chat:stop')).isStopped, true);
      await assertTakenBack(studio);
    });

    test(`${one.id}, ${cli}: a stop takes back what the agent wrote and Studio had not heard of`, async (t) => {
      const studio = await begun(t, one, cli);
      await workedUnread(studio);
      assert.equal((await studio.call('chat:stop')).isStopped, true);
      await assertTakenBack(studio);
    });
  }

for (const one of CASES)
  test(`${one.id}: a message comes back with its text when the product cannot be read after it`, async (t) => {
    const studio = await begun(t, one, 'claude');
    studio.events.length = 0;
    await studio.send('Baue um.', { messageId: 'eins' });
    await studio.built();
    await studio.send('Danach.', { messageId: 'zwei' });
    await until(() => studio.events.some(({ type, ids }) => type === 'waiting' && ids.includes('zwei')), 'the wait');
    const loop = join(studio.folder, 'assets/images/kreis.svg');
    const emit = studio.events.push.bind(studio.events);
    // The message is out of the chat by then, and the state is read next.
    studio.events.push = (event) => {
      if (event.type === 'taken-back') symlinkSync(loop, loop);

      return emit(event);
    };

    assert.equal((await studio.call('chat:take-back', { messageId: 'zwei' })).text, 'Danach.');
    rmSync(loop);
    assert.equal((await studio.call('chat:stop', { messageId: 'eins' })).text, 'Baue um.');
    const errors = studio.events.filter(({ type }) => type === 'error').map(({ text }) => text);
    assert.deepEqual([...new Set(errors)], [MAYBE_OUTDATED]);
    assert.match(studio.logged.join('\n'), /kreis\.svg/u);
  });

test('a file edited from outside after the last write of the agent stays', async (t) => {
  const studio = await begun(t, CASES[1], 'claude');
  await studio.send('Baue um.');
  await studio.built();
  await writeFile(join(studio.folder, 'elements/neues/element.html'), 'fremd');
  assert.equal((await studio.call('chat:stop')).isStopped, true);
  assert.equal(await readFile(join(studio.folder, 'elements/neues/element.html'), 'utf8'), 'fremd');
  assert.equal(await readFile(join(studio.folder, OLD), 'utf8'), PICTURE);
});
