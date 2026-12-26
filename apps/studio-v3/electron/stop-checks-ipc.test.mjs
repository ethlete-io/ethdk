import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CASES, studioWith, until } from './fixtures/names-turn-studio.mjs';
import { writeSectionPick } from './fixtures/section-pick.mjs';
import { designRootOf } from './product-state.mjs';
import { productWritesSettled } from './queue.mjs';
import { shownProjectOf } from './shown-copy.mjs';
import { historyOf, statesDirOf } from './states.mjs';

const OLD = 'assets/images/alt.svg';
const OUTSIDE = 'assets/images/fremd.svg';
const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg"/>\n';
const REPAIR = /Antworte nicht darauf/u;
const ASKED = JSON.stringify({
  step: 'startseite',
  questions: [
    {
      id: 'ton',
      text: 'Welcher Ton passt?',
      choice: 'single',
      options: [
        { id: 'ruhig', label: 'Ruhig' },
        { id: 'laut', label: 'Laut' },
      ],
      recommended: ['ruhig'],
      why: 'Ruhig passt zum Rest.',
    },
  ],
});
const FAKE = (cli, dir, folder) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const { dir, folder, cli } = ${JSON.stringify({ dir, folder, cli })};
const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
let count = 0;
const put = (name, text) => {
  const file = path.join(folder, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const write = (name, text) => {
  const file = path.join(folder, name);
  const id = 'w' + process.pid + '-' + ++count;
  if (cli === 'claude') {
    line({ type: 'assistant', message: { id: 'm' + id, content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: file, content: text } }] } });
    put(name, text);
    line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
  } else {
    const item = { id, type: 'file_change', changes: [{ path: file, kind: 'update' }] };
    line({ type: 'item.started', item });
    put(name, text);
    line({ type: 'item.completed', item: { ...item, status: 'completed' } });
  }
};
const copyRound = (to) => {
  const from = path.join(folder, 'pages/start/layouts-round-1');
  for (const name of fs.readdirSync(from).filter((one) => one.startsWith('seite.')))
    write('pages/start/' + to + '/' + name, fs.readFileSync(path.join(from, name), 'utf8'));
};
const reached = () => setTimeout(() => fs.writeFileSync(path.join(dir, 'reached'), ''), 300);
const end = (text) => {
  if (cli === 'claude') {
    line({ type: 'assistant', message: { id: 'a' + process.pid + Date.now(), content: [{ type: 'text', text }] } });
    line({ type: 'result', is_error: false, duration_ms: 1, result: text });
  } else {
    line({ type: 'item.completed', item: { id: 'i0', type: 'agent_message', text } });
    line({ type: 'turn.completed' });
    process.exit(0);
  }
};
const act = (text) => {
  fs.appendFileSync(path.join(dir, 'log.jsonl'), JSON.stringify({ kind: 'chat', text }) + '\\n');
  if (cli === 'codex') line({ type: 'thread.started', thread_id: 'thread-1' });
  if (${REPAIR}.test(text)) {
    write('${OLD}', 'repaired');
    write('elements/weiteres/element.html', 'half');
    return reached();
  }
  if (text.includes('Frag mich')) {
    write('start/questions.json', ${JSON.stringify(ASKED)});
    if (text.includes('Baue')) copyRound('layouts-round-2');
    return end('Gefragt.');
  }
  if (text.includes('Nachtrag')) {
    write('${OLD}', 'zwei');
    write('elements/drittes/element.html', 'zwei');
    if (text.includes('läuft')) return reached();
    if (text.includes('Fragen')) write('start/questions.json', '{ kaputt');
    else copyRound('layouts-round-3');
    return end('Auch gut.');
  }
  if (text.includes('Befehl')) {
    line({ type: 'item.started', item: { id: 'c1', type: 'command_execution', command: 'x' } });
    put('${OLD}', 'half');
    return reached();
  }
  if (text.includes('Bereich gewählt')) {
    const own = fs.readdirSync(path.join(folder, 'elements')).filter((name) => fs.existsSync(path.join(folder, 'elements', name, name + '.html')));
    for (const name of own) write('elements/' + name + '/' + name + '.html', 'half');
    if (!text.includes('Baue')) {
      write('elements/neues/element.html', 'half');
      return reached();
    }
  }
  if (text.includes('Baue')) {
    write('${OLD}', 'half');
    write('elements/neues/element.html', 'half');
    if (text.includes('Fragen')) {
      write('start/questions.json', '{ kaputt');
      return end('Gut gemacht.');
    }
    copyRound('layouts-round-2');
  }
  end('Gut gemacht.');
};
let input = '';
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  if (cli === 'codex') return (input += chunk);
  for (const one of chunk.split('\\n').filter(Boolean)) act(JSON.stringify(JSON.parse(one).message.content));
}).on('end', () => cli === 'codex' && act(input));
setInterval(() => undefined, 1000);
`;

const filesOf = async (folder) => {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = entries.filter((entry) => entry.isFile()).map(({ parentPath, name }) => join(parentPath, name));
  const own = paths.filter((path) => !/\/(?:comments\/|start\/(?:chat|agent-sessions)\.json$)/u.test(path)).sort();

  return Object.fromEntries(await Promise.all(own.map(async (path) => [path, await readFile(path, 'utf8')])));
};

const begun = async (t, one, cli, { prepare = () => undefined } = {}) => {
  const looks = { begun: 0, rounds: [], end: Promise.withResolvers() };
  // Before the hooks of the fixture: closing Studio waits for the check this holds.
  t.after(() => looks.end.resolve());
  const renderCheck = async (state, round) => {
    looks.begun++;
    looks.rounds.push(round);
    await looks.end.promise;

    return { shots: [], findings: [], only: null };
  };
  const studio = await studioWith(t, {
    ...one,
    more: { layoutFanOut: { renderCheck } },
    prepare: async (folder) => {
      await mkdir(join(folder, 'assets/images'), { recursive: true });
      await writeFile(join(folder, OLD), PICTURE);
      await prepare(folder);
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
  const send = (text) => studio.call('chat:send', { text, step: 'startseite' });
  await send('Hallo.');
  await idle();
  const note = () =>
    studio.call('comment:add', {
      comment: { step: 'startseite', round: null, option: 'start', optionName: 'Start', x: 0.5, y: 0.5, text: 'Luft.' },
    });

  return {
    ...studio,
    looks,
    dir,
    idle,
    send,
    note,
    read: (path) => readFile(join(studio.folder, path), 'utf8'),
    reached: () => until(() => existsSync(join(studio.userData, 'reached')), 'the work'),
    before: await filesOf(studio.folder),
  };
};

const PHASES = {
  checks: { text: 'Baue um.', reached: ({ looks }) => until(() => looks.begun > 0, 'the checks') },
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

const PICK_PHASES = {
  'its turn': { text: 'Bereich gewählt.', reached: (studio) => studio.reached() },
  'the checks': { text: 'Baue: Bereich gewählt.', reached: PHASES.checks.reached },
  'a repair turn': { text: 'Baue Fragen: Bereich gewählt.', reached: (studio) => studio.reached() },
};
const pickBegun = (t, one, cli) =>
  begun(t, one, cli, {
    prepare: (folder) =>
      writeSectionPick(folder, { name: one.id, section: one.section, piece: one.component }, { replaces: true }),
  });

for (const one of CASES)
  for (const cli of ['claude', 'codex'])
    for (const [phase, { text, reached }] of Object.entries(PICK_PHASES))
      test(`${one.id}, ${cli}: a stop during ${phase} after a pick drops only the files of the agent`, async (t) => {
        const studio = await pickBegun(t, one, cli);
        const page = `elements/${one.section}/${one.section}.html`;
        const old = await studio.read(page);
        await studio.pick(1, { id: 'wide', section: one.section, text });
        await reached(studio);
        assert.equal(await studio.read(page), 'half');
        const { states } = await historyOf(studio.dir);
        const mark = studio.events.findLast(({ type }) => type === 'delivered');
        assert.equal(mark.isPick, true);
        const isWaiting = phase === 'its turn';
        const waiting =
          isWaiting && studio.call('chat:send', { text: 'Danach.', step: 'startseite', messageId: 'zwei' });
        if (isWaiting)
          await until(() => studio.events.some(({ type, ids }) => type === 'waiting' && ids.includes('zwei')), 'wait');

        const result = await studio.call('chat:stop', { messageId: mark.ids.at(-1) });
        assert.equal(result.isStopped, true, JSON.stringify(result));
        assert.deepEqual([result.text, result.ids, result.pictures], ['', [], []]);
        studio.looks.end.resolve();
        await waiting;
        if (isWaiting)
          await until(async () => (await studio.chats()).some((sent) => sent.text.includes('Danach.')), 'the message');
        await studio.idle();

        const now = await studio.read(page);
        assert.ok(now !== old && /mitmarke/iu.test(now), now);
        assert.equal(await studio.read(OLD), PICTURE);
        assert.ok(!existsSync(join(studio.folder, 'elements/neues')));
        assert.ok(!existsSync(join(studio.folder, 'pages/start/layouts-round-2')));
        assert.equal((await studio.read('start/chat.json')).split(text).length, 2, 'the line stays once');
        assert.deepEqual(
          studio.events.filter(({ type }) => type === 'error'),
          [],
        );
        assert.deepEqual(
          (await historyOf(studio.dir)).states.slice(0, states.length).map(({ id }) => id),
          states.map(({ id }) => id),
        );
        const { text: told } = (await studio.chats()).at(-1);
        if (isWaiting) assert.ok(told.includes('Studio hat den Stand gewechselt.'), told);
      });

const LATER_PHASES = {
  'its turn': { text: 'Nachtrag läuft.', reached: (studio) => studio.reached() },
  'the checks': {
    text: 'Nachtrag.',
    reached: ({ looks }) => until(() => looks.rounds.includes(3), 'the checks of the later turn'),
  },
  'a repair turn': { text: 'Nachtrag Fragen.', reached: (studio) => studio.reached() },
};

for (const one of CASES)
  for (const cli of ['claude', 'codex'])
    for (const isPick of [true, false])
      for (const [phase, { text, reached }] of Object.entries(LATER_PHASES)) {
        const what = isPick ? 'a pick' : 'a message';
        test(`${one.id}, ${cli}: a stop during ${phase} after ${what} sent during checks keeps the work before`, async (t) => {
          const studio = await pickBegun(t, one, cli);
          const page = `elements/${one.section}/${one.section}.html`;
          const old = await studio.read(page);
          await studio.send('Baue um.');
          await until(() => studio.looks.begun > 0, 'the checks');
          if (isPick) await studio.pick(1, { id: 'wide', section: one.section, text });
          else await studio.send(text);
          await reached(studio);
          assert.equal(await studio.read(OLD), phase === 'a repair turn' ? 'repaired' : 'zwei');
          const mark = studio.events.findLast(({ type }) => type === 'delivered');

          const result = await studio.call('chat:stop', { messageId: mark.ids.at(-1) });
          assert.equal(result.isStopped, true, JSON.stringify(result));
          assert.equal(result.text, isPick ? '' : text);
          assert.equal(await studio.read(OLD), 'half', 'the work before');
          const checked = studio.looks.rounds.length;
          studio.looks.end.resolve();
          await studio.idle();

          assert.deepEqual([...new Set(studio.looks.rounds.slice(checked))], [2], 'the work before is checked again');
          assert.equal(await studio.read(OLD), 'half');
          assert.equal(await studio.read('elements/neues/element.html'), 'half');
          assert.ok(existsSync(join(studio.folder, 'pages/start/layouts-round-2')), 'the round before');
          for (const gone of ['elements/drittes', 'elements/weiteres', 'pages/start/layouts-round-3'])
            assert.ok(!existsSync(join(studio.folder, gone)), gone);
          const now = await studio.read(page);
          assert.equal(now !== old && /mitmarke/iu.test(now), isPick, now);
          const log = await studio.read('start/chat.json');
          assert.ok(log.includes('Baue um.') && log.includes('Gut gemacht.'), 'the answer before');
          assert.equal(log.includes(text), isPick);
          assert.deepEqual(
            studio.events.filter(({ type }) => type === 'error'),
            [],
          );
          assert.deepEqual(await studio.call('chat:stop'), { isStopped: false, isRefused: false }, 'landed');
          const shown = join(designRootOf(shownProjectOf(studio.userData, studio.project)), 'tomflix');
          assert.equal(await readFile(join(shown, OLD), 'utf8'), 'half', 'the person sees it');
        });
      }

const askedIn = (studio) => studio.events.filter(({ type, set }) => type === 'questions' && set.questions.length);
const STEPS = {
  'a foundation pick': {
    begin: (studio) =>
      studio.call('option:adopt', { step: 'schrift', round: 1, id: 'a', text: 'Schrift gewählt, Nachtrag läuft.' }),
    line: 'Schrift gewählt',
  },
  'a pick for a whole page': {
    begin: (studio) => studio.pick(1, { text: 'Seite gewählt, Nachtrag läuft.' }),
    line: 'Seite gewählt',
  },
  'answers to questions': {
    before: async (studio) => {
      await studio.send('Frag mich.');
      await studio.idle();
      assert.equal(askedIn(studio).length, 1, 'the card before');
    },
    begin: (studio) =>
      studio.call('chat:answer', { answers: { ton: ['laut'] }, text: 'Laut, Nachtrag läuft.', messageId: 'antwort' }),
    line: '"laut"',
  },
};

for (const one of CASES)
  for (const cli of ['claude', 'codex'])
    for (const [what, { before, begin, line }] of Object.entries(STEPS))
      test(`${one.id}, ${cli}: a stop after ${what} drops the work of the agent and keeps the decision`, async (t) => {
        const studio = await begun(t, one, cli, {
          prepare: (folder) =>
            copyFile(
              new URL('./fixtures/b1946-test-4/.ethlete/design/tomflix/start/typography-round-1.json', import.meta.url),
              join(folder, 'start/typography-round-1.json'),
            ),
        });
        studio.looks.end.resolve();
        await before?.(studio);
        const working = begin(studio);
        await studio.reached();
        await working;
        const mark = studio.events.findLast(({ type }) => type === 'delivered');
        assert.equal(mark.isPick, true);
        const result = await studio.call('chat:stop', { messageId: mark.ids.at(-1) });
        assert.equal(result.isStopped, true, JSON.stringify(result));
        assert.deepEqual([result.text, result.ids], ['', []]);
        await studio.idle();
        assert.equal(await studio.read(OLD), PICTURE);
        assert.ok(!existsSync(join(studio.folder, 'elements/drittes')));
        assert.ok((await studio.read('start/chat.json')).includes(line), 'the decision stays');
        if (before) assert.match(await studio.read('start/answers.json'), /laut/u);
        assert.deepEqual(
          studio.events.filter(({ type }) => type === 'error'),
          [],
        );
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
