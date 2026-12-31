import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { ROUND_BRIEF } from './fixtures/round-brief.mjs';
import { shownProjectOf } from './shown-copy.mjs';

const ROUND = 'pages/start/layouts-round-1';
const OTHER = 'zweites';
const MESSAGE = 'Zeichne die Seite.';
const NOTE = 'Halte den Stand fest.';
/** The drawer `a` ends its page at once, the others leave a half page and wait for the file `go`; ended before it, each writes once more. */
const FAKE = (cli, dir) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const { cli, dir, round, brief } = ${JSON.stringify({ cli, dir, round: ROUND, brief: ROUND_BRIEF })};
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
const folder = fs.existsSync('product.json') ? process.cwd() : null;
let count = 0;
let last = null;
const put = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const write = (file, text) => {
  const id = 'w' + process.pid + '-' + ++count;
  if (cli === 'claude') {
    line({ type: 'assistant', message: { id: 'm' + id, content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: file, content: text } }] } });
    put(file, text);
    return line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
  }
  const item = { id, type: 'file_change', changes: [{ path: file, kind: 'update' }] };
  line({ type: 'item.started', item });
  put(file, text);
  line({ type: 'item.completed', item: { ...item, status: 'completed' } });
};
const end = (text) => {
  if (cli === 'claude') {
    line({ type: 'assistant', message: { id: 'a' + process.pid + '-' + ++count, content: [{ type: 'text', text }] } });
    return line({ type: 'result', is_error: false, duration_ms: 1, result: text });
  }
  line({ type: 'item.completed', item: { id: 'i0', type: 'agent_message', text } });
  line({ type: 'turn.completed' });
  process.exit(0);
};
const page = (id) => '<main><section data-section="' + id + '" data-name="Teil"><h1>Seite ' + id + '</h1><p>Text</p></section></main>';
process.on('SIGTERM', () => {
  if (last) setTimeout(() => { put(last, 'late'); process.exit(0); }, 400);
  else process.exit(0);
});
const act = (text) => {
  if (cli === 'codex') line({ type: 'thread.started', thread_id: 'thread-1' });
  const id = /Your variant: id .([a-z]+)./.exec(text)?.[1];
  if (id) {
    const file = path.join(folder, round, id + '.html');
    if (id === 'a') {
      write(path.join(folder, 'assets/images/neu.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
      write(file, fs.existsSync(path.join(dir, 'bad')) ? '<main>' : page(id));
      return end('Fertig.');
    }
    last = file;
    write(file, '<main>');
    const wait = () => {
      if (!fs.existsSync(path.join(dir, 'go'))) return setTimeout(wait, 30);
      last = null;
      write(file, page(id));
      end('Fertig.');
    };
    return wait();
  }
  fs.appendFileSync(path.join(dir, 'log.jsonl'), JSON.stringify({ kind: 'chat', text }) + '\\n');
  if (cli === 'claude' && text.includes('answer with only this JSON')) {
    const plan = () => (fs.existsSync(path.join(dir, 'hold')) ? setTimeout(plan, 30) : end(brief));
    return plan();
  }
  if (cli === 'codex' && text.includes(${JSON.stringify(MESSAGE)})) {
    const own = path.join(process.cwd(), folder ? '' : 'tomflix', round);
    write(path.join(own, 'a.html'), page('a'));
    last = path.join(own, 'b.html');
    write(last, '<main>');
    const wait = () => {
      if (!fs.existsSync(path.join(dir, 'go'))) return setTimeout(wait, 30);
      last = null;
      write(path.join(own, 'b.html'), page('b'));
      end('Fertig.');
    };
    return wait();
  }
  if (text.includes(${JSON.stringify(NOTE)})) {
    const note = path.join(folder, 'assets/notiz.txt');
    write(note, text.includes('Nochmal') ? fs.readFileSync(note, 'utf8') + ' zwei' : 'Notiz');
    if (fs.existsSync(path.join(dir, 'late'))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400);
    write(path.join(folder, round, 'notiz.txt'), 'Notiz');
    const answer = () => (fs.existsSync(path.join(dir, 'hold')) ? setTimeout(answer, 30) : end('Gut.'));
    return answer();
  }
  end('Gut.');
};
if (cli === 'claude') {
  process.stdin.setEncoding('utf8').on('data', (chunk) => {
    for (const one of chunk.split('\\n').filter(Boolean)) {
      const content = JSON.parse(one).message.content;
      act(typeof content === 'string' ? content : content.map(({ text }) => text ?? '').join('\\n'));
    }
  });
  setInterval(() => undefined, 1000);
} else {
  let text = '';
  process.stdin.setEncoding('utf8').on('data', (chunk) => (text += chunk)).on('end', () => act(text || process.argv.at(-1)));
}
`;
const filesOf = async (folder) => {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = entries.filter((entry) => entry.isFile()).map(({ parentPath, name }) => join(parentPath, name));
  const own = paths.filter((path) => !/\/start\/(?:chat|agent-sessions)\.json(?:\.[\w.-]+\.tmp)?$/u.test(path)).sort();

  return Object.fromEntries(await Promise.all(own.map(async (path) => [path, await readFile(path, 'utf8')])));
};

const begun = async (t, one, cli, { prepare = () => undefined } = {}) => {
  const studio = await studioWith(t, {
    ...one,
    prepare: async (folder) => {
      await rm(join(folder, 'pages/start'), { recursive: true, force: true });
      await prepare(folder);
      await cp(folder, join(dirname(folder), OTHER), { recursive: true });
    },
  });
  await writeFile(join(studio.userData, 'bin', cli), FAKE(cli, studio.userData), { mode: 0o755 });
  await writeFile(join(studio.userData, 'studio-v3-agent.json'), JSON.stringify({ cli }));
  const other = join(dirname(studio.folder), OTHER);
  const shown = join(shownProjectOf(studio.userData, studio.project), '.ethlete', 'design', 'tomflix');
  const copied = () => readFile(`${shown}.copied.json`, 'utf8').then(JSON.parse, () => ({}));
  await until(async () => 'product.json' in (await copied()), 'the shown copy');
  const isBusy = (key) => studio.events.findLast((event) => event.type === 'busy' && event.key === key)?.busy;

  return {
    ...studio,
    other,
    copied,
    isBusy,
    before: await filesOf(studio.folder),
    send: (more = {}) => studio.call('chat:send', { text: MESSAGE, step: 'startseite', ...more }),
    read: (path) => readFile(join(studio.folder, path), 'utf8').catch(() => null),
    twoRun: async () => {
      await until(() => existsSync(join(studio.folder, ROUND, 'b.html')), 'the running drawers');
      if (cli === 'codex') return;
      await until(() => existsSync(join(studio.folder, ROUND, 'c.html')), 'the last drawer');
      await until(async () => `${ROUND}/a.html` in (await copied()), 'the finished variant');
    },
  };
};

for (const one of CASES)
  for (const cli of ['claude', 'codex'])
    test(`${one.id}, ${cli}: a stop with one variant finished takes the whole round back, the next message draws`, async (t) => {
      const studio = await begun(t, one, cli);
      await studio.send();
      await studio.twoRun();
      await writeFile(join(studio.folder, 'assets', 'fremd.txt'), 'von aussen');
      const stopped = await studio.call('chat:stop');
      assert.deepEqual([stopped.isStopped, stopped.text], [true, MESSAGE]);
      const after = { ...studio.before, [join(studio.folder, 'assets', 'fremd.txt')]: 'von aussen' };
      assert.deepEqual(await filesOf(studio.folder), after);
      assert.equal(existsSync(join(studio.folder, ROUND)), false);
      await delay(700);
      assert.deepEqual(await filesOf(studio.folder), after, 'a late write of a drawer came through');
      const left = Object.keys(await studio.copied()).filter((path) => /layouts-round|neu\.svg/u.test(path));
      assert.deepEqual(left, []);
      assert.equal(studio.isBusy('tomflix'), false);
      assert.deepEqual(
        studio.events.filter(({ type }) => type === 'error'),
        [],
      );

      await studio.open('go');
      await studio.send();
      await until(() => studio.isBusy('tomflix') === false && existsSync(join(studio.folder, ROUND)), 'the next round');
      assert.match(await studio.read(`${ROUND}/b.html`), /Seite b/u);
    });

for (const one of CASES) {
  test(`${one.id}: a stop keeps the drafts an attempt before left`, async (t) => {
    const kept = ['a', 'b', 'c'].flatMap((id) => [
      [`${ROUND}/${id}.html`, `<section data-section="${id}"><h1>Alt ${id}</h1></section>`],
      [`${ROUND}/${id}.undrawn.json`, JSON.stringify({ id, refused: ['boom'] })],
    ]);
    const studio = await begun(t, one, 'claude', {
      prepare: async (folder) => {
        await mkdir(join(folder, ROUND), { recursive: true });
        await Promise.all(kept.map(([path, text]) => writeFile(join(folder, path), text)));
      },
    });
    await studio.send();
    await until(async () => (await studio.read(`${ROUND}/c.html`)) === '<main>', 'the last drawer');
    await until(async () => `${ROUND}/a.json` in (await studio.copied()), 'the finished variant');
    await studio.call('chat:stop');
    await delay(700);

    for (const id of ['a', 'b', 'c']) {
      assert.match((await studio.read(`${ROUND}/${id}.html`)) ?? 'gone', /<h1>(?:Alt|Seite) [abc]<\/h1>/u);
      assert.equal(await studio.read(`${ROUND}/${id}.json`), null, 'none is offered');
      assert.ok(await studio.read(`${ROUND}/${id}.undrawn.json`), 'each still counts as set aside');
    }
  });

  test(`${one.id}: a stop after a draft was set aside leaves nothing of the round`, async (t) => {
    const studio = await begun(t, one, 'claude');
    await studio.open('bad');
    await studio.send();
    await until(() => existsSync(join(studio.folder, ROUND, 'c.html')), 'the last drawer');
    await until(() => existsSync(join(studio.folder, ROUND, 'a.undrawn.json')), 'the draft set aside');
    assert.equal((await studio.call('chat:stop')).isStopped, true);
    await delay(700);
    assert.equal(existsSync(join(studio.folder, ROUND)), false);
    assert.deepEqual(await filesOf(studio.folder), studio.before);
  });

  test(`${one.id}: a stop while the round is planned starts no drawer`, async (t) => {
    const studio = await begun(t, one, 'claude');
    await studio.open('hold');
    await studio.send();
    await until(async () => (await studio.chats()).length > 0, 'the plan');
    const stopped = await studio.call('chat:stop');
    assert.deepEqual([stopped.isStopped, stopped.text], [true, MESSAGE]);
    await rm(join(studio.userData, 'hold'));
    await delay(700);
    assert.deepEqual(await filesOf(studio.folder), studio.before);
  });

  test(`${one.id}: the round of another product goes on`, async (t) => {
    const studio = await begun(t, one, 'claude');
    const second = { key: OTHER, productId: OTHER };
    await studio.call('product:watch', second);
    await Promise.all([studio.send(), studio.send(second)]);
    await studio.twoRun();
    await until(() => existsSync(join(studio.other, ROUND, 'c.html')), 'the other round');
    assert.equal((await studio.call('chat:stop')).isStopped, true);
    assert.equal(studio.isBusy(OTHER), true);
    await studio.open('go');
    await until(() => studio.isBusy(OTHER) === false, 'the end of the other round');
    for (const id of ['a', 'b', 'c'])
      assert.match(await readFile(join(studio.other, ROUND, `${id}.html`), 'utf8'), new RegExp(`Seite ${id}`, 'u'));
    assert.equal(existsSync(join(studio.folder, ROUND)), false);
  });
}

const SEEN = {
  context: 'Startseite, Variante b',
  openRound: 'Startseite, Runde 1',
  contextSection: 'b',
  frameErrors: [{ file: `${ROUND}/b.html`, text: 'kaputt' }],
};
const FIRST = { ...SEEN, text: 'Lieber ruhiger.', messageId: 'zwei' };
const SECOND = { ...SEEN, text: 'Und mit mehr Platz.', messageId: 'drei' };
const isPlan = (text) => text.includes('answer with only this JSON');
const isWaiting = (studio, id) => () => studio.events.some(({ type, ids }) => type === 'waiting' && ids.includes(id));
/** The messages the agent got after the first, once the round they started has ended. */
const drawnAgain = async (studio, count, fresh = count) => {
  await until(() => existsSync(join(studio.folder, ROUND, 'c.html')), 'the drawers of the next round');
  await studio.open('go');
  await until(async () => (await studio.chats()).length > count, 'every message');
  await until(() => studio.isBusy('tomflix') === false, 'the end of the next round');
  for (const id of ['a', 'b', 'c'])
    assert.match(await studio.read(`${ROUND}/${id}.html`), new RegExp(`Seite ${id}`, 'u'));
  assert.deepEqual(
    studio.events.filter(({ type }) => type === 'error'),
    [],
  );
  const sent = (await studio.chats()).slice(1).map(({ text }) => text);
  assert.equal(sent.length, count);
  for (const text of sent.slice(-fresh)) assert.doesNotMatch(text, /in Studio:|gezeigten Ansicht|kaputt/u);

  return sent;
};
const planning = async (t, one) => {
  const studio = await begun(t, one, 'claude');
  await studio.open('hold');
  await studio.send();
  await until(async () => (await studio.chats()).length > 0, 'the plan');

  return studio;
};

for (const one of CASES) {
  test(`${one.id}: a message that waits behind the plan starts the round after a stop`, async (t) => {
    const studio = await planning(t, one);
    const waiting = studio.send(FIRST);
    await until(isWaiting(studio, 'zwei'), 'the wait');
    assert.equal((await studio.call('chat:stop')).isStopped, true);
    await waiting;
    await rm(join(studio.userData, 'hold'));
    const [first] = await drawnAgain(studio, 1);
    assert.ok(first.includes(FIRST.text) && isPlan(first), first);
    assert.equal(studio.events.findLast(({ type }) => type === 'delivered').isRound, true);
  });

  test(`${one.id}: of two waiting messages the first starts the round and the second waits for its plan`, async (t) => {
    const studio = await planning(t, one);
    const waiting = [studio.send(FIRST)];
    await until(isWaiting(studio, 'zwei'), 'the first wait');
    waiting.push(studio.send(SECOND));
    await until(isWaiting(studio, 'drei'), 'the second wait');
    assert.equal((await studio.call('chat:stop')).isStopped, true);
    await Promise.all(waiting);
    await until(async () => (await studio.chats()).length > 1, 'the next plan');
    await delay(300);
    assert.equal((await studio.chats()).length, 2, 'the second message did not wait');
    const kept = JSON.parse(await studio.read('start/chat.json'));
    assert.doesNotMatch(JSON.stringify(kept), /Variante b|Runde 1/u);
    await rm(join(studio.userData, 'hold'));
    const [first, second] = await drawnAgain(studio, 2);
    assert.ok(first.includes(FIRST.text) && isPlan(first), first);
    assert.ok(second.includes(SECOND.text) && !isPlan(second), second);
  });

  test(`${one.id}: a message sent while the stop runs starts the round`, async (t) => {
    const studio = await begun(t, one, 'claude');
    await studio.send();
    await studio.twoRun();
    const stopping = studio.call('chat:stop');
    const sending = studio.send(FIRST);
    assert.equal((await stopping).isStopped, true);
    await sending;
    const [first] = await drawnAgain(studio, 1);
    assert.ok(first.includes(FIRST.text) && isPlan(first), first);
  });

  test(`${one.id}: behind a waiting message, one sent while the stop runs starts no second round`, async (t) => {
    const studio = await planning(t, one);
    const waiting = studio.send(FIRST);
    await until(isWaiting(studio, 'zwei'), 'the wait');
    const stopping = studio.call('chat:stop');
    const sending = studio.send(SECOND);
    assert.equal((await stopping).isStopped, true);
    await Promise.all([waiting, sending]);
    await rm(join(studio.userData, 'hold'));
    const [first, second] = await drawnAgain(studio, 2);
    assert.ok(first.includes(FIRST.text) && isPlan(first), first);
    assert.ok(second.includes(SECOND.text) && !isPlan(second), second);
  });
}

const chatOf = async (studio) => JSON.parse(await studio.read('start/chat.json')).map(({ text }) => text);
const isAnswered = (studio, said) => async () => (await chatOf(studio)).includes(said);
const saidOf = (studio, said) => studio.events.filter(({ type, text }) => type === 'text' && text === said).length;
const hasSaid = (studio, said) => () => studio.events.some(({ type, text }) => type === 'text' && text === said);
for (const one of CASES) {
  test(`${one.id}: a stop beside an answered message ends the round and keeps the message with its answer`, async (t) => {
    const studio = await begun(t, one, 'claude');
    await studio.send({ messageId: 'eins' });
    await studio.twoRun();
    await studio.send({ ...SEEN, text: NOTE, messageId: 'zwei' });
    await until(isAnswered(studio, 'Gut.'), 'the answer');
    assert.equal(studio.events.findLast(({ type }) => type === 'delivered').isBeside, true);
    await delay(500);
    assert.equal('assets/notiz.txt' in (await studio.copied()), false, 'the work landed before the round');
    assert.equal(saidOf(studio, 'Gut.'), 0, 'the answer shows before its work');
    const stopped = await studio.call('chat:stop', { messageId: 'eins' });
    assert.deepEqual([stopped.isStopped, stopped.text, stopped.ids], [true, MESSAGE, ['eins']]);
    assert.equal(existsSync(join(studio.folder, ROUND)), false);
    const note = { [join(studio.folder, 'assets', 'notiz.txt')]: 'Notiz' };
    assert.deepEqual(await filesOf(studio.folder), { ...studio.before, ...note });
    assert.ok('assets/notiz.txt' in (await studio.copied()), 'the work of the answered message did not land');
    assert.equal(saidOf(studio, 'Gut.'), 1, 'the answer shows once, with its work');
    const chat = await chatOf(studio);
    assert.ok(chat.includes(NOTE) && chat.includes('Gut.') && !chat.includes(MESSAGE), chat.join('|'));
    assert.equal(studio.isBusy('tomflix'), false);
    await delay(300);
    assert.equal((await studio.chats()).length, 2, 'the answered message went out again');

    await studio.open('go');
    await studio.send();
    await until(() => studio.isBusy('tomflix') === false && existsSync(join(studio.folder, ROUND)), 'the next round');
    assert.match(await studio.read(`${ROUND}/b.html`), /Seite b/u);
  });

  test(`${one.id}: a stop beside a message without its answer sends that one again, first in line`, async (t) => {
    const studio = await begun(t, one, 'claude');
    await studio.send({ messageId: 'eins' });
    await studio.twoRun();
    await studio.open('hold');
    const sending = [studio.send({ ...SEEN, text: NOTE, messageId: 'zwei' })];
    await until(() => existsSync(join(studio.folder, ROUND, 'notiz.txt')), 'the half work');
    sending.push(studio.send(SECOND));
    await until(isWaiting(studio, 'drei'), 'the wait');
    const stopped = await studio.call('chat:stop', { messageId: 'eins' });
    assert.deepEqual([stopped.isStopped, stopped.text, stopped.ids], [true, MESSAGE, ['eins']]);
    await Promise.all(sending);
    assert.deepEqual(await filesOf(studio.folder), studio.before);
    const chat = await chatOf(studio);
    assert.ok(chat.includes(NOTE) && !chat.includes(MESSAGE), chat.join('|'));
    await rm(join(studio.userData, 'hold'));
    const [, first, second] = await drawnAgain(studio, 3, 2);
    assert.ok(first.includes(NOTE) && isPlan(first), first);
    assert.ok(second.includes(SECOND.text) && !isPlan(second), second);
  });

  test(`${one.id}: a stop beside a message without its answer keeps what an answered one wrote in the same file`, async (t) => {
    const studio = await begun(t, one, 'claude');
    const note = () => studio.read('assets/notiz.txt');
    await studio.send({ messageId: 'eins' });
    await studio.twoRun();
    await studio.send({ ...SEEN, text: NOTE, messageId: 'zwei' });
    await until(isAnswered(studio, 'Gut.'), 'the answer');
    await studio.open('hold');
    const sending = studio.send({ ...SEEN, text: `${NOTE} Nochmal.`, messageId: 'drei' });
    await until(async () => (await note()) === 'Notiz zwei', 'the half work');
    const stopped = await studio.call('chat:stop', { messageId: 'eins' });
    assert.deepEqual([stopped.isStopped, stopped.text, stopped.ids], [true, MESSAGE, ['eins']]);
    await sending;
    assert.equal(await note(), 'Notiz');
    await rm(join(studio.userData, 'hold'));
    const again = (await drawnAgain(studio, 3, 1)).at(-1);
    assert.ok(again.includes('Nochmal.') && isPlan(again), again);
    assert.equal(await note(), 'Notiz');
  });

  test(`${one.id}: a stop takes a file of the round back that the agent writes again as it ends`, async (t) => {
    const studio = await begun(t, one, 'claude');
    await studio.send({ messageId: 'eins' });
    await studio.twoRun();
    await studio.send({ ...SEEN, text: NOTE, messageId: 'zwei' });
    await until(isAnswered(studio, 'Gut.'), 'the answer');
    await studio.open('hold');
    await studio.open('late');
    const sending = studio.send({ ...SEEN, text: `${NOTE} Nochmal.`, messageId: 'drei' });
    await until(async () => (await studio.read('assets/notiz.txt')) === 'Notiz zwei', 'the first write');
    assert.equal((await studio.call('chat:stop', { messageId: 'eins' })).isStopped, true);
    await sending;
    assert.equal(existsSync(join(studio.folder, ROUND, 'notiz.txt')), false);
    await rm(join(studio.userData, 'hold'));
    assert.ok(isPlan((await drawnAgain(studio, 3, 1)).at(-1)), 'the message sent again starts no round');
    assert.equal(await studio.read('assets/notiz.txt'), 'Notiz');
  });

  test(`${one.id}: a pick beside the round leaves the round what a stop ends`, async (t) => {
    const studio = await begun(t, one, 'claude', {
      prepare: (folder) =>
        cp(
          new URL('./fixtures/b1946-test-4/.ethlete/design/tomflix/start/typography-round-1.json', import.meta.url),
          join(folder, 'start/typography-round-2.json'),
        ),
    });
    await studio.send({ messageId: 'eins' });
    await studio.twoRun();
    await studio.call('option:adopt', { step: 'schrift', round: 2, id: 'a', text: 'Schrift gewählt.' });
    await until(hasSaid(studio, 'Gut.'), 'the answer');
    assert.equal(studio.events.findLast(({ type }) => type === 'delivered').isBeside, true);
    const stopped = await studio.call('chat:stop', { messageId: 'eins' });
    assert.deepEqual([stopped.isStopped, stopped.text, stopped.ids], [true, MESSAGE, ['eins']]);
    assert.equal(existsSync(join(studio.folder, ROUND)), false);
    const chat = await readFile(join(studio.folder, 'start/chat.json'), 'utf8');
    assert.ok(chat.includes('Schrift gewählt.') && !chat.includes(MESSAGE), chat);
    assert.equal(studio.isBusy('tomflix'), false);
  });

  test(`${one.id}: once the round is drawn, the window hears which message still runs`, async (t) => {
    const studio = await begun(t, one, 'claude');
    await studio.send({ messageId: 'eins' });
    await studio.twoRun();
    await studio.open('hold');
    await studio.send({ text: NOTE, messageId: 'zwei' });
    await until(() => existsSync(join(studio.folder, ROUND, 'notiz.txt')), 'the half work');
    await studio.open('go');
    const isTold = () => !studio.events.findLast(({ type }) => type === 'delivered').isBeside;
    await until(isTold, 'the end of the round');
    assert.equal(studio.isBusy('tomflix'), true);
    await rm(join(studio.userData, 'hold'));
    await until(() => studio.isBusy('tomflix') === false, 'the end');
    assert.equal(await studio.read('assets/notiz.txt'), 'Notiz');
  });
}
