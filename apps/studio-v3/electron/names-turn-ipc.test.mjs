import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { copyOfCase } from './fixtures/case-dir.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const PAGES = fileURLToPath(new URL('./fixtures/split-pages', import.meta.url));
const CASES = [
  {
    id: 'lagerleitstand',
    component: 'kennzahl',
    section: 'kennzahlen',
    further:
      '<main><section data-section="team" data-name="Team"><h1>Schicht</h1><p>Früh und spät</p></section></main>',
  },
  {
    id: 'tischlerei',
    component: 'frage',
    section: 'fragen',
    further: '<section data-section="team" data-name="Team"><h1>Werkstatt</h1><p>Sechs Leute</p></section>',
  },
];
const ROUND = 'pages/start/layouts-round-';

const FAKE_CLAUDE = (dir) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const dir = ${JSON.stringify(dir)};
const log = (entry) => fs.appendFileSync(path.join(dir, 'log.jsonl'), JSON.stringify({ pid: process.pid, ...entry }) + '\\n');
const reply = (text) => {
  const line = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
  line({ type: 'assistant', message: { id: 'msg-' + process.pid + '-' + Date.now(), content: [{ type: 'text', text }] } });
  line({ type: 'result', is_error: false, duration_ms: 1, result: text });
};
const gate = (name) => new Promise((resolve) => {
  const check = () => (fs.existsSync(path.join(dir, name)) ? resolve() : setTimeout(check, 20));
  check();
});
let kind = null;
process.on('SIGTERM', () => {
  log({ kind, end: true });
  process.exit(0);
});
process.stdin.setEncoding('utf8').on('data', async (chunk) => {
  for (const line of chunk.split('\\n').filter(Boolean)) {
    const text = JSON.parse(line).message.content;
    kind = JSON.stringify(text).includes('Give names to the building blocks') ? 'names' : 'chat';
    log({ kind, text: JSON.stringify(text) });
    await gate(kind);
    reply(kind === 'chat' ? 'Gut.' : fs.readFileSync(path.join(dir, 'answer.txt'), 'utf8'));
  }
});
setInterval(() => undefined, 1000);
`;

/** What a message to the agent says about renamed parts: old key to key now. */
const renamesIn = (text) => new Map([...text.matchAll(/^- (\S+)\/ → (\S+)\/$/gmu)].map(([, from, to]) => [from, to]));

const until = async (check, what) => {
  for (let tries = 0; tries < 800; tries++) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail(`timed out: ${what}`);
};

const writeRound = async (folder, pageId, { html }) => {
  const dir = join(folder, `pages/${pageId}/layouts-round-1`);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'seite.html'), html);
  await writeFile(join(dir, 'seite.css'), 'h1 { margin: 0; }');
  await writeFile(
    join(dir, 'seite.json'),
    JSON.stringify({ name: 'Team', why: 'Weil.', recommended: true, page: { name: 'Team' } }),
  );
};

const studioWith = async (t, { id, component, section, answer, prepare = () => undefined }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-names-turn-'));
  const project = copyOfCase('STUDIO_V3_FAN_OUT_CASE', 'studio-v3-names-turn-project-');
  const folder = join(project, '.ethlete', 'design', 'tomflix');
  for (const part of ['pages', 'elements', 'components', 'start/adopted.json', 'start/agent-sessions.json'])
    await rm(join(folder, part), { recursive: true, force: true });
  await cp(join(PAGES, id), folder, { recursive: true });
  const bin = join(dir, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), FAKE_CLAUDE(dir), { mode: 0o755 });
  await writeFile(
    join(dir, 'answer.txt'),
    answer ??
      JSON.stringify({
        names: { [`components/${component}`]: 'Neuer Name', [`elements/${section}`]: 'Neuer Bereich' },
        same: [],
      }),
  );
  await writeFile(join(dir, 'studio-v3-agent.json'), JSON.stringify({ cli: 'claude' }));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_RECORD: '',
    STUDIO_V3_AGENT_LOG: '',
    CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
  });
  const handlers = new Map();
  const events = [];
  const logged = [];
  for (const level of ['error', 'info']) t.mock.method(console, level, (line) => logged.push(String(line)));
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => dir },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_name, event) => events.push(event) },
    },
  });
  t.after(async () => {
    await stop();
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
    await rm(project, { recursive: true, force: true });
  });
  const request = { key: 'tomflix', productId: 'tomflix' };
  const call = (name, more = {}) => handlers.get(name)({}, { ...request, ...more });
  const lines = () => readFile(join(dir, 'log.jsonl'), 'utf8').then(completeJsonlLines, () => []);
  const ids = async (kind) => (await readdir(join(folder, kind)).catch(() => [])).sort();
  await prepare(folder);
  await call('product:watch');

  return {
    folder,
    events,
    logged,
    stop,
    open: (name) => writeFile(join(dir, name), ''),
    close: (name) => rm(join(dir, name)),
    answerWith: (answer) => writeFile(join(dir, 'answer.txt'), JSON.stringify(answer)),
    answer: (names) => writeFile(join(dir, 'answer.txt'), JSON.stringify({ names, same: [] })),
    asked: async () => (await lines()).filter(({ kind, end }) => kind === 'names' && !end),
    ended: async () => (await lines()).filter(({ kind, end }) => kind === 'names' && end),
    chats: async () => (await lines()).filter(({ kind, end }) => kind === 'chat' && !end),
    call,
    pick: (round, more = {}) =>
      call('option:adopt', { step: 'startseite', round, id: 'seite', text: 'Seite gewählt.', ...more }),
    ids: async () => ({ elements: await ids('elements'), components: await ids('components') }),
    isNamed: async () =>
      (await ids('components')).includes('neuer-name') && (await ids('elements')).includes('neuer-bereich'),
    chatIdle: () => events.some(({ type, busy }) => type === 'busy' && !busy),
  };
};

for (const one of CASES) {
  test(`${one.id}: the better names land after the pick and the renderer hears of them`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.open('names');
    await studio.pick(1);

    await until(studio.isNamed, 'names on disk');
    await until(
      () => studio.events.some((event) => event.type === 'start' && JSON.stringify(event).includes('neuer-bereich')),
      'names in a start event',
    );
    await until(async () => !(await studio.ids()).components.includes(one.component), 'the old name is gone');
    assert.equal((await studio.asked()).length, 1);
    assert.deepEqual(
      studio.events.filter(({ type, text }) => type === 'error' && !text.startsWith('Zwei Flächen')),
      [],
    );
  });

  test(`${one.id}: the names wait for the end of an open turn`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('names');
    await studio.pick(1);
    await until(
      async () => (await studio.chats()).length && (await studio.ended()).length,
      'the names answered, the chat at work',
    );
    const before = await studio.ids();
    await delay(1000);

    assert.deepEqual(await studio.ids(), before);
    assert.ok(before.components.includes(one.component));
    await studio.open('chat');
    await until(studio.isNamed, 'names after the turn');
  });

  test(`${one.id}: a wish on a component from before the names reaches it as it is called now`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.open('names');
    await studio.pick(1);
    await until(() => studio.logged.some((line) => line.endsWith(': named')), 'the names');
    assert.ok(await studio.isNamed());

    await studio.call('chat:send', {
      text: 'Bitte ruhiger.',
      step: 'startseite',
      context: 'Startseite',
      contextComponent: one.component,
    });
    await until(async () => (await studio.chats()).some(({ text }) => text.includes('Bitte ruhiger.')), 'the wish');
    const { text } = (await studio.chats()).find((chat) => chat.text.includes('Bitte ruhiger.'));
    assert.match(text, /Komponente neuer-name/u);
    assert.doesNotMatch(text, new RegExp(`Komponente ${one.component}(?![\\w-])`, 'u'));
  });

  test(`${one.id}: a pin on a component from before the names stands on it as it is called now`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.open('names');
    await studio.pick(1);
    await until(() => studio.logged.some((line) => line.endsWith(': named')), 'the names');

    const comment = { step: 'startseite', round: null, option: 'aktuell', optionName: 'Aktuell', x: 1, y: 1 };
    await studio.call('comment:add', {
      comment: { ...comment, text: 'Hier.', componentId: one.component },
    });
    const [file] = await readdir(join(studio.folder, 'comments'));
    const pin = JSON.parse(await readFile(join(studio.folder, 'comments', file), 'utf8'));
    assert.equal(pin.componentId, 'neuer-name');
  });

  for (const renamesSeen of [0, 1])
    test(`${one.id}: a wish and a pin on a section keep its id on the page after ${renamesSeen} seen names`, async (t) => {
      const studio = await studioWith(t, one);
      await studio.open('chat');
      await studio.open('names');
      await studio.pick(1);
      await until(() => studio.logged.some((line) => line.endsWith(': named')), 'the names');
      assert.ok(await studio.isNamed());
      const { page } = studio.events.findLast(({ type }) => type === 'start');
      assert.ok(page.sections.some(({ id }) => id === one.section));

      await studio.call('chat:send', {
        text: 'Bitte ruhiger.',
        step: 'startseite',
        context: 'Startseite',
        contextSection: one.section,
        renamesSeen,
      });
      await until(async () => (await studio.chats()).some(({ text }) => text.includes('Bitte ruhiger.')), 'the wish');
      const { text } = (await studio.chats()).find((chat) => chat.text.includes('Bitte ruhiger.'));
      const comment = { step: 'startseite', round: null, option: 'aktuell', optionName: 'Aktuell', x: 1, y: 1 };
      await studio.call('comment:add', { comment: { ...comment, text: 'Hier.', sectionId: one.section }, renamesSeen });
      const [file] = await readdir(join(studio.folder, 'comments'));
      const pin = JSON.parse(await readFile(join(studio.folder, 'comments', file), 'utf8'));

      assert.deepEqual([/\(Abschnitt ([\w-]+)\)/u.exec(text)?.[1], pin.sectionId], [one.section, one.section]);
    });

  test(`${one.id}: a wish that knows the names stays on the component that took over an old id`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.pick(1);
    await until(async () => (await studio.asked()).length, 'the names turn');
    const other = (await studio.ids()).components.find((id) => id !== one.component);
    await studio.answer({ [`components/${one.component}`]: 'Neuer Name', [`components/${other}`]: one.component });
    await studio.open('names');
    const renamesNow = () => studio.events.findLast(({ type }) => type === 'start')?.renames ?? [];
    await until(() => renamesNow().length, 'the names in a start event');
    assert.equal(renamesNow()[0][`components/${other}`], one.component);
    await until(() => studio.logged.some((line) => line.endsWith(': named')), 'the names');

    await studio.call('chat:send', {
      text: 'Bitte ruhiger.',
      step: 'startseite',
      context: 'Startseite',
      contextComponent: one.component,
      renamesSeen: renamesNow().length,
    });
    await until(async () => (await studio.chats()).some(({ text }) => text.includes('Bitte ruhiger.')), 'the wish');
    const { text } = (await studio.chats()).find((chat) => chat.text.includes('Bitte ruhiger.'));
    assert.match(text, new RegExp(`Komponente ${one.component}(?![\\w-])`, 'u'));
  });

  test(`${one.id}: the next message tells the agent once what the parts are called now`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.pick(1);
    await until(async () => (await studio.asked()).length, 'the names turn');
    const messageOf = async (text) => {
      await studio.call('chat:send', { text });
      await until(async () => (await studio.chats()).some((chat) => chat.text.includes(text)), text);

      return JSON.parse((await studio.chats()).find((chat) => chat.text.includes(text)).text);
    };
    const { elements } = await studio.ids();
    const drawnOf = (ending) =>
      readFile(join(studio.folder, `elements/${one.section}/${one.section}.${ending}`), 'utf8').catch(() => null);
    const [before, code] = await Promise.all([drawnOf('html'), drawnOf('component.ts')]);
    await until(studio.chatIdle, 'the chat idle');
    await studio.open('names');
    await until(() => studio.logged.some((line) => line.endsWith(': named')), 'the names');
    assert.ok(elements.includes(one.section) && (await studio.isNamed()));
    await studio.close('chat');

    const told = renamesIn(await messageOf('Etwas ruhiger.'));
    const nowOf = (key) => told.get(key)?.split('/')[1] ?? key.split('/')[1];
    const dir = join(studio.folder, `pages/start/${one.section}-round-1`);
    const html = before.replace(/(studio-component-)([\w-]+)/gu, (_, tag, id) => `${tag}${nowOf(`components/${id}`)}`);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'a.html'), `${html}\n<p>Dazu.</p>`);
    if (code) await writeFile(join(dir, 'a.component.ts'), code);
    await writeFile(join(dir, 'a.css'), 'p { margin: 0; }');
    await writeFile(join(dir, 'a.json'), JSON.stringify({ name: 'Satz dazu', why: 'Weil.', direct: true }));
    await studio.open('chat');
    await until(
      () =>
        studio.events.some(
          ({ type, text }) => (type === 'noted' && /Satz dazu/u.test(text)) || /Satz dazu/u.test(text ?? ''),
        ),
      'the end of the change',
    );
    assert.deepEqual(
      studio.events.filter(({ text }) => /hat nicht geklappt/u.test(text ?? '')).map(({ text }) => text),
      [],
    );
    assert.equal(told.get(`components/${one.component}`), 'components/neuer-name');
    assert.equal(told.get(`elements/${one.section}`), 'elements/neuer-bereich');
    assert.deepEqual([...renamesIn(await messageOf('Und jetzt größer.'))], []);
  });

  test(`${one.id}: a new pick stops the names turn of the old one`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.pick(1);
    await until(async () => (await studio.asked()).length === 1, 'the first question');
    const [first] = await studio.asked();
    await cp(join(studio.folder, `${ROUND}1`), join(studio.folder, `${ROUND}2`), { recursive: true });
    await studio.pick(2);
    await until(async () => (await studio.asked()).length === 2, 'the second question');

    assert.deepEqual(
      (await studio.ended()).map(({ pid }) => pid),
      [first.pid],
    );
    await studio.open('names');
    await until(studio.isNamed, 'names of the second pick');
  });

  test(`${one.id}: a newer round of the page stops the names turn`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.pick(1);
    await until(async () => (await studio.asked()).length === 1, 'the question');
    await cp(join(studio.folder, `${ROUND}1`), join(studio.folder, `${ROUND}2`), { recursive: true });

    await until(async () => (await studio.ended()).length === 1, 'the turn stopped');
    assert.ok((await studio.ids()).components.includes(one.component));
  });

  test(`${one.id}: the pick and the reading of a further page leave the names turn of the start page alone`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.pick(1);
    await until(async () => (await studio.asked()).length === 1, 'the question');
    for (const round of [1, 2]) {
      const dir = join(studio.folder, `pages/team/layouts-round-${round}`);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, 'seite.html'), one.further);
      await writeFile(join(dir, 'seite.css'), 'h1 { margin: 0; }');
      await writeFile(
        join(dir, 'seite.json'),
        JSON.stringify({ name: 'Team', why: 'Weil.', recommended: true, page: { name: 'Team' } }),
      );
      await studio.call('page:show', { pageId: 'team' });
      await until(
        () =>
          studio.events.some(
            ({ type, pageId, layoutRounds }) =>
              type === 'start' && pageId === 'team' && layoutRounds.some(({ number }) => number === round),
          ),
        'the round of the further page in a start event',
      );
      await studio.pick(round, { pageId: 'team' });
    }
    await delay(500);

    assert.deepEqual(await studio.ended(), []);
    assert.equal((await studio.asked()).length, 1);
    assert.match(await readFile(join(studio.folder, 'pages/team/content.html'), 'utf8'), /data-section="team"/u);
    await studio.open('names');
    await until(studio.isNamed, 'the names of the start page');
    assert.equal((await studio.asked()).length, 1);
    assert.deepEqual(
      studio.logged.filter((line) => line.includes('extraction of')),
      [],
    );
  });

  test(`${one.id}: an answer without names leaves no component with the id of a class, the reason is only in the log`, async (t) => {
    const studio = await studioWith(t, { ...one, answer: 'Das kann ich nicht.' });
    await studio.open('chat');
    await studio.open('names');
    await studio.pick(1);
    const before = await studio.ids();
    assert.ok(before.components.includes(one.component));

    await until(() => studio.logged.some((line) => /names of tomflix.*no JSON/u.test(line)), 'the reason in the log');
    await until(studio.chatIdle, 'the chat idle');
    await until(async () => !(await studio.ids()).components.includes(one.component), 'the id without a class');
    const after = await studio.ids();
    assert.deepEqual([after.elements, after.components.length], [before.elements, before.components.length]);
    assert.ok(!JSON.stringify(studio.events).includes('no JSON'));
    const errors = studio.events.filter(({ type }) => type === 'error');
    assert.equal(errors.length, 1);
    assert.match(errors[0].text, /^Zwei Flächen, die übereinander liegen/u);
  });
}

const rowsOf = (words, tag) =>
  `<h2>${words[0]}</h2><ul>${words.map((word) => `<li class="zeile"><${tag}>${word}</${tag}><${tag}>${word} mehr</${tag}></li>`).join('')}</ul>`;
const NEW_SECTIONS = {
  a: rowsOf(['Eins', 'Zwei', 'Drei'], 'strong'),
  b: `<h2>Weiter</h2><div>${['Vier', 'Fünf'].map((word) => `<p class="spalte"><img src="x.png" alt="${word}" /><em>${word}</em></p>`).join('')}</div>`,
};
const NEW_CSS = 'h2 { margin: 0; } .zeile { border-bottom: 1px solid currentColor; }';
const inputsIn = (source) => [...source.matchAll(/(\w+) = input/gu)].map(([, name]) => name);

for (const one of CASES) {
  const sectionOf = ({ folder }) => readFile(join(folder, `elements/${one.section}/${one.section}.json`), 'utf8');
  const withNewSections = async (t, { answer } = {}) => {
    const studio = await studioWith(t, { ...one, answer });
    await studio.open('chat');
    const sourceOf = (id) => readFile(join(studio.folder, `components/${id}/${id}.component.ts`), 'utf8');

    return {
      ...studio,
      sourceOf,
      inputs: async (id) => inputsIn(await sourceOf(id)),
      /** The write removes the old folders last. */
      settled: async (names = []) => {
        const left = async () =>
          (await studio.ids()).components.filter((id) => !names.includes(id) && !/^baustein(?:-\d+)?$/u.test(id));
        await until(async () => (await left()).length === 0, 'no component is called after a class');
      },
      propose: async (after = one.section) => {
        const dir = join(studio.folder, 'pages/start/new-sections-round-1');
        await mkdir(dir, { recursive: true });
        for (const [id, html] of Object.entries(NEW_SECTIONS)) {
          await writeFile(join(dir, `${id}.html`), html);
          await writeFile(join(dir, `${id}.css`), NEW_CSS);
          const section = { id: `neu-${id}`, name: `Neu ${id}`, after };
          await writeFile(join(dir, `${id}.json`), JSON.stringify({ name: id, why: 'Weil.', section }));
        }
      },
      wish: async () => {
        const dir = join(studio.folder, `pages/start/${one.section}-round-1`);
        await mkdir(dir, { recursive: true });
        await writeFile(join(dir, 'a.html'), NEW_SECTIONS.a);
        await writeFile(join(dir, 'a.css'), NEW_CSS);
        await writeFile(join(dir, 'a.json'), JSON.stringify({ name: 'Neue Reihe', why: 'Weil.', direct: true }));
      },
      take: async (id) => {
        const before = (await studio.ids()).components;
        await studio.pick(1, { section: 'new-sections', after: true, id });

        return (await studio.ids()).components.filter((component) => !before.includes(component));
      },
    };
  };

  test(`${one.id}: the pick of a new section names its component and its numbered input`, async (t) => {
    const studio = await withNewSections(t);
    await studio.pick(1);
    await studio.open('names');
    await until(async () => studio.logged.some((line) => line.endsWith(': named')), 'the names of the start page');
    await studio.propose();
    await studio.close('names');
    const asked = (await studio.asked()).length;
    const [id, ...others] = await studio.take('a');
    assert.deepEqual(others, []);
    assert.match(id, /^baustein-\d+$/u);
    const numbered = (await studio.inputs(id)).filter((input) => /\d$/u.test(input));
    assert.equal(numbered.length, 1);
    await studio.answer({ [`components/${id}`]: 'Ware', [`components/${id}.${numbered[0]}`]: 'Zusatz' });
    await studio.open('names');
    await until(
      async () => (await studio.inputs('ware').catch(() => [])).includes('zusatz'),
      'the names of the new component and its input',
    );
    assert.equal((await studio.asked()).length, asked + 1);
  });

  test(`${one.id}: a direct change names its component and its numbered input`, async (t) => {
    const studio = await withNewSections(t);
    await studio.pick(1);
    await studio.open('names');
    await until(async () => studio.logged.some((line) => line.endsWith(': named')), 'the names of the start page');
    await until(studio.chatIdle, 'the chat idle');
    await studio.close('names');
    const asked = (await studio.asked()).length;
    const before = (await studio.ids()).components;
    const noted = new Set(studio.events.map(({ changeId }) => changeId));
    await studio.wish();
    await studio.call('chat:send', { text: 'Mach daraus eine Reihe.' });
    await until(
      () => studio.events.some(({ type, changeId }) => type === 'noted' && changeId && !noted.has(changeId)),
      'the change in the page',
    );
    const [id, ...others] = (await studio.ids()).components.filter((component) => !before.includes(component));
    assert.deepEqual(others, []);
    const numbered = (await studio.inputs(id)).filter((input) => /\d$/u.test(input));
    assert.equal(numbered.length, 1);
    await studio.answer({ [`components/${id}`]: 'Ware', [`components/${id}.${numbered[0]}`]: 'Zusatz' });
    await studio.open('names');
    await until(
      async () => (await studio.inputs('ware').catch(() => [])).includes('zusatz'),
      'the names of the new component and its input',
    );
    assert.equal((await studio.asked()).length, asked + 1);
  });

  test(`${one.id}: a direct change is taken over once when the ends of two turns overlap`, async (t) => {
    const studio = await withNewSections(t);
    await studio.pick(1);
    await studio.open('names');
    await until(async () => studio.logged.some((line) => line.endsWith(': named')), 'the names of the start page');
    await until(studio.chatIdle, 'the chat idle');
    await studio.close('chat');
    const from = studio.events.length;
    const asked = (await studio.chats()).length;
    await studio.wish();
    await Promise.all([
      studio.call('chat:send', { text: 'Mach daraus eine Reihe.' }),
      studio.call('chat:send', { key: 'zweiter', text: 'Und noch etwas.' }),
    ]);
    await until(async () => (await studio.chats()).length === asked + 2, 'two turns at work');
    await studio.open('chat');
    const later = () => studio.events.slice(from);
    await until(() => later().some(({ type, changeId }) => type === 'noted' && changeId), 'the change in the page');
    await until(
      () => ['tomflix', 'zweiter'].every((key) => later().some((event) => event.key === key && event.busy === false)),
      'both chats idle',
    );
    await delay(1000);
    assert.equal(later().filter(({ type, changeId }) => type === 'noted' && changeId).length, 1);
    assert.deepEqual(
      later().filter(({ text }) => /hat nicht geklappt/u.test(text ?? '')),
      [],
    );
    assert.deepEqual(
      studio.logged.filter((line) => /is dropped/u.test(line)),
      [],
    );
  });

  test(`${one.id}: picks that follow each other fast lose no name, those of the start page included`, async (t) => {
    const studio = await withNewSections(t);
    await studio.propose();
    await studio.pick(1);
    const first = await studio.take('a');
    const second = await studio.take('b');
    assert.deepEqual([first.length, second.length], [1, 1]);
    await studio.answer({
      [`components/${one.component}`]: 'Neuer Name',
      [`elements/${one.section}`]: 'Neuer Bereich',
      [`components/${first[0]}`]: 'Ware',
      [`components/${second[0]}`]: 'Spalte',
    });
    await studio.open('names');
    await until(async () => (await studio.ids()).components.includes('ware'), 'the names');
    await until(
      async () => /"Neuer Bereich"/u.test(await sectionOf(studio)),
      'the label of the section, its id is in the round',
    );
    const names = ['neuer-name', 'ware', 'spalte'];
    await studio.settled(names);
    const { components } = await studio.ids();
    assert.ok(
      names.every((id) => components.includes(id)),
      String(components),
    );
  });

  test(`${one.id}: a new pick of the start page still names what the pick of a further page brought`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.pick(1);
    await until(async () => (await studio.asked()).length === 1, 'the first question');
    await writeRound(studio.folder, 'team', {
      html: one.further.replace(
        '</section>',
        `${['Eins', 'Zwei'].map((word) => `<div class="tile"><h3>${word}</h3><p>${word} mehr</p></div>`).join('')}</section>`,
      ),
    });
    const before = (await studio.ids()).components;
    await studio.pick(1, { pageId: 'team' });
    const [added] = (await studio.ids()).components.filter((id) => !before.includes(id));
    assert.ok(added, `the further page brings a component: ${studio.logged}`);
    await until(async () => (await studio.asked()).length === 2, 'the question with the further page');
    await studio.answer({ [`components/${one.component}`]: 'Neuer Name', [`components/${added}`]: 'Platz' });
    await cp(join(studio.folder, `${ROUND}1`), join(studio.folder, `${ROUND}2`), { recursive: true });
    await studio.pick(2, { pageId: 'start' });
    await studio.open('names');

    await until(async () => (await studio.ids()).components.includes('platz'), 'the name of the further component');
    assert.ok((await studio.ids()).components.includes('neuer-name'));
  });

  test(`${one.id}: what an answer calls one thing but cannot become one is asked for again, once`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    const dir = join(studio.folder, `${ROUND}1`);
    const kinds = ['tile', 'box'];
    const items = (kind) =>
      ['Eins', 'Zwei'].map((word) => `<div class="${kind}"><h3>${word}</h3><p>${word} mehr</p></div>`).join('');
    const sections = kinds.map(
      (kind) => `<section data-section="${kind}s" data-name="${kind}s">${items(kind)}</section>`,
    );
    const html = await readFile(join(dir, 'seite.html'), 'utf8');
    const at = html.lastIndexOf('</section>') + '</section>'.length;
    await writeFile(join(dir, 'seite.html'), html.slice(0, at) + sections.join('') + html.slice(at));
    const css = await readFile(join(dir, 'seite.css'), 'utf8');
    await writeFile(join(dir, 'seite.css'), `${css}\n[data-section="boxs"] h3 { color: red; }\n`);
    await studio.pick(1);
    await until(async () => (await studio.asked()).length === 1, 'the first question');
    await studio.answerWith({ names: { 'components/tile': 'Angebot' }, same: [['components/tile', 'components/box']] });
    await studio.open('names');

    await until(async () => (await studio.asked()).length === 2, 'the second question');
    await until(async () => (await studio.ids()).components.includes('angebot'), 'the first name');
    await delay(1000);
    assert.equal((await studio.asked()).length, 2);
  });

  test(`${one.id}: a failed names turn after a new section leaves no class and no numbered input`, async (t) => {
    const studio = await withNewSections(t, { answer: 'Das kann ich nicht.' });
    await studio.propose();
    await studio.pick(1);
    const [id] = await studio.take('a');
    await studio.open('names');
    await until(async () => (await studio.inputs(id)).every((input) => !/\d$/u.test(input)), 'inputs without a number');
    await studio.settled();
  });
}

const reopened = async (t, one, studio) => {
  const kept = join(studio.folder, '..', 'kept');
  await cp(studio.folder, kept, { recursive: true });
  await studio.stop();

  return studioWith(t, {
    ...one,
    prepare: async (folder) => {
      await rm(folder, { recursive: true });
      await cp(kept, folder, { recursive: true });
    },
  });
};

const FAILED = 'Das kann ich nicht.';
const unnamedIn = async (folder) => {
  const ids = await readdir(join(folder, 'components'));
  const names = await Promise.all(
    ids.map(async (id) => [id, JSON.parse(await readFile(join(folder, `components/${id}/${id}.json`), 'utf8')).name]),
  );

  return names.filter(([, name]) => /^Baustein/u.test(name)).map(([id]) => id);
};

for (const one of CASES) {
  test(`${one.id}: what a failed names turn left is asked for once when the product opens`, async (t) => {
    const first = await studioWith(t, { ...one, answer: FAILED });
    await first.open('chat');
    await first.open('names');
    await first.pick(1);
    await until(() => first.logged.some((line) => line.endsWith(': named')), 'the stand-ins');
    await until(first.chatIdle, 'the chat idle');
    await first.call('product:watch');
    await delay(500);
    assert.equal((await first.asked()).length, 1, 'the same opening asks nothing again');
    const [id] = await unnamedIn(first.folder);
    const again = await reopened(t, one, first);
    await again.answer({ [`components/${id}`]: 'Ware' });
    await again.open('names');
    await until(async () => (await again.ids()).components.includes('ware'), 'the name');
    await again.call('product:watch');
    await delay(500);
    assert.equal((await again.asked()).length, 1);
    assert.equal((await again.chats()).length, 0);
    assert.deepEqual(
      again.events.filter(({ type }) => ['text', 'noted', 'error'].includes(type)),
      [],
    );
  });
}

const stateWordsIn = async (folder) => {
  const ids = await readdir(join(folder, 'components'));
  const splits = await Promise.all(
    ids.map(async (id) => [id, JSON.parse(await readFile(join(folder, `components/${id}/${id}.split.json`), 'utf8'))]),
  );

  return splits.flatMap(([id, { slots }]) =>
    slots
      .filter(({ type }) => type === 'state')
      .flatMap(({ name, options }) => options.map((word) => ({ key: `components/${id}.${name}.${word}`, word }))),
  );
};

for (const one of CASES) {
  test(`${one.id}: a names turn cut off by closing Studio names once after the next opening`, async (t) => {
    const first = await studioWith(t, one);
    await first.open('chat');
    await first.pick(1);
    await until(async () => (await first.asked()).length === 1, 'the question');
    await until(first.chatIdle, 'the chat idle');
    const again = await reopened(t, one, first);
    const unnamed = await unnamedIn(again.folder);
    const before = (await again.ids()).components;
    await until(async () => (await again.asked()).length === 1, 'the question of the next opening');
    const words = ['Ware', 'Posten', 'Merkmal', 'Zusatz', 'Vorrat', 'Beleg'].slice(0, unnamed.length);
    const states = await stateWordsIn(again.folder);
    assert.equal(states.length > 0, one.id === 'lagerleitstand', 'one fixture has a state');
    await again.answer({
      ...Object.fromEntries(unnamed.map((id, at) => [`components/${id}`, words[at]])),
      ...Object.fromEntries(states.map(({ key }, at) => [key, `Lage ${at + 1}`])),
    });
    await again.open('names');
    await until(async () => (await again.ids()).components.includes('ware'), 'the name');
    await until(() => !unnamed.some((id) => existsSync(join(again.folder, 'components', id))), 'the old ids are gone');
    await again.call('product:watch');
    await delay(500);

    assert.equal((await again.asked()).length, 1);
    const named = [...before.filter((id) => !unnamed.includes(id)), ...words.map((word) => word.toLowerCase())];
    assert.deepEqual((await again.ids()).components, named.sort());
    assert.equal(again.logged.filter((line) => line.endsWith(': named')).length, 1);
    assert.deepEqual(await unnamedIn(again.folder), []);
    assert.deepEqual(
      (await stateWordsIn(again.folder)).map(({ word }) => word),
      states.map((_state, at) => `Lage ${at + 1}`),
    );
  });
}

test('a stop of Studio ends the names turn', async (t) => {
  const studio = await studioWith(t, CASES[0]);
  await studio.open('chat');
  await studio.pick(1);
  await until(async () => (await studio.asked()).length === 1, 'the question');
  await studio.stop();

  await until(async () => (await studio.ended()).length === 1, 'the turn ended');
});

test('a stop of Studio resolves only when the check after a turn writes nothing more', async (t) => {
  const studio = await studioWith(t, CASES[1]);
  await studio.open('chat');
  await studio.pick(1);
  await until(async () => (await studio.asked()).length === 1, 'the question');
  const round = join(studio.folder, `${ROUND}2`);
  await cp(join(studio.folder, `${ROUND}1`), round, { recursive: true });
  await until(async () => (await studio.ended()).length === 1, 'the turn stopped');
  await studio.stop();
  const source = join(round, 'seite.component.ts');
  await rm(source, { force: true });
  await delay(1_000);

  assert.equal(existsSync(source), false, 'nothing writes into the round after the stop');
});
