import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { agentsEnded } from './fixtures/agents-ended.mjs';
import { copyOfCase } from './fixtures/case-dir.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';
import { REPAIR_TEXT, REPAIRED_TEXT } from './pick-repair.mjs';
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

const BESIDE = 'Was fehlt noch?';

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
    log({ kind });
    if (kind === 'chat') fs.appendFileSync(path.join(dir, 'chat.jsonl'), JSON.stringify(text) + '\\n');
    if (kind === 'chat' && JSON.stringify(text).includes('nicht in Bausteine zerlegen')) {
      const own = path.join(dir, 'repair-of-pick');
      await gate(fs.existsSync(own + '.held') && JSON.stringify(text).includes('„seite“') ? 'repair-of-pick' : 'repair');
      const { to, html } = JSON.parse(fs.readFileSync(path.join(dir, 'repair'), 'utf8'));
      if (to) fs.writeFileSync(to, html);
    }
    if (JSON.stringify(text).includes('kann diese Dateien nicht lesen')) await gate('slip');
    await gate(JSON.stringify(text).includes(${JSON.stringify(BESIDE)}) ? 'beside' : kind);
    reply(kind === 'chat' ? 'Gut.' : fs.readFileSync(path.join(dir, 'answer.txt'), 'utf8'));
  }
});
setInterval(() => undefined, 1000);
`;

const until = async (check, what) => {
  for (let tries = 0; tries < 800; tries++) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail(`timed out: ${what}`);
};

const studioWith = async (t, { id, component, section, answer }) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-pick-repair-'));
  const project = copyOfCase('STUDIO_V3_FAN_OUT_CASE', 'studio-v3-pick-repair-project-');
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
    await agentsEnded();
    process.env = previous;
    await rm(dir, { recursive: true, force: true });
    await rm(project, { recursive: true, force: true });
  });
  const request = { key: 'tomflix', productId: 'tomflix' };
  const call = (name, more = {}) => handlers.get(name)({}, { ...request, ...more });
  const lines = () => readFile(join(dir, 'log.jsonl'), 'utf8').then(completeJsonlLines, () => []);
  const ids = async (kind) => (await readdir(join(folder, kind)).catch(() => [])).sort();
  await call('product:watch');

  return {
    folder,
    events,
    logged,
    stop,
    // The fake agent reads the file as soon as it exists: written in place, it can find it empty and die.
    repair: async (file) => {
      await writeFile(join(dir, 'repair.part'), JSON.stringify(file));
      await rename(join(dir, 'repair.part'), join(dir, 'repair'));
    },
    sent: async () => (await readFile(join(dir, 'chat.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean),
    said: () => events.filter(({ type }) => type === 'text').map(({ text }) => text),
    noted: () => events.filter(({ type }) => type === 'noted').map(({ text }) => text),
    gaveUp: () => events.some(({ type, text }) => type === 'error' && /ist nicht dabei/u.test(text)),
    isHeld: () =>
      events
        .findLast(({ type }) => type === 'start')
        .layoutRounds.at(-1)
        .variants.some(({ inWork }) => inWork),
    open: (name) => writeFile(join(dir, name), ''),
    close: (name) => rm(join(dir, name)),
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

const BROKEN = '<main data-section="kopf" data-name="Kopf"><p>{ offen</p></main>\n';
const UNLIKE = '<section data-section="wege" data-name="Wege"><h2>Wege</h2><ul><li>Hin</li><li>Her</li></ul></section>';
const isRepair = (text) => text.includes('nicht in Bausteine zerlegen');

const breakVariant = async (studio) => {
  const path = join(studio.folder, `${ROUND}1/seite.html`);
  const html = await readFile(path, 'utf8');
  for (const ending of ['html', 'css', 'component.ts', 'json'])
    await cp(join(studio.folder, `${ROUND}1/seite.${ending}`), join(studio.folder, `${ROUND}1/zweite.${ending}`));
  await writeFile(path, BROKEN);

  return { to: path, html };
};
const writeFurtherPage = async (studio, one) => {
  const dir = join(studio.folder, 'pages/team/layouts-round-1');
  await mkdir(dir, { recursive: true });
  for (const id of ['a', 'b']) {
    await writeFile(join(dir, `${id}.html`), id === 'a' ? one.further : UNLIKE);
    await writeFile(join(dir, `${id}.css`), 'p { margin: 0; }');
    await writeFile(
      join(dir, `${id}.json`),
      JSON.stringify({ name: `Weg ${id}`, why: 'Weil.', recommended: id === 'a', page: { name: 'Team' } }),
    );
  }

  return dir;
};
const linesOf = (studio, line) => studio.said().filter((text) => text === line).length;

for (const one of CASES) {
  test(`${one.id}: a refused pick is made again by itself once the agent repaired the variant`, async (t) => {
    const studio = await studioWith(t, one);
    const repaired = await breakVariant(studio);
    await studio.open('chat');
    await studio.open('names');
    await studio.pick(1);

    assert.deepEqual(studio.said(), [REPAIR_TEXT]);
    assert.deepEqual(await studio.ids(), { elements: [], components: [] });
    await studio.repair(repaired);
    await until(async () => (await studio.ids()).elements.length, 'the pick made again');
    await until(() => studio.noted().length, 'the line of the pick');
    await until(
      async () => (await studio.sent()).some((text) => text.includes('Seite gewählt.')),
      'the agent hears it',
    );
    await delay(500);
    assert.deepEqual(studio.noted(), ['Seite gewählt.']);
    assert.deepEqual(
      studio.said().filter((text) => text !== 'Gut.'),
      [REPAIR_TEXT],
    );
    assert.equal((await studio.sent()).filter(isRepair).length, 1);
  });

  for (const when of ['rests', 'works'])
    test(`${one.id}: the repair of a pick refused while the agent ${when} says that the person chose the look`, async (t) => {
      const studio = await studioWith(t, one);
      const repaired = await breakVariant(studio);
      await studio.repair(repaired);
      await studio.open('names');
      if (when === 'works') {
        void studio.call('chat:send', { text: 'Wie weit bist du?', step: 'startseite' });
        await until(async () => (await studio.sent()).length, 'the agent is at work');
      }
      await studio.pick(1);
      await studio.open('chat');
      await until(() => studio.noted().length, 'the pick made again');
      const repairs = (await studio.sent()).filter(isRepair);
      assert.equal(repairs.length, 1);
      assert.match(repairs[0], /Die Person hat die Variante „[^“]+“ gewählt\. Ändere ihr Aussehen nicht\./u);
    });

  test(`${one.id}: a pick refused while the agent works costs one repair and is made again after it`, async (t) => {
    const studio = await studioWith(t, one);
    const repaired = await breakVariant(studio);
    // The agent answers the repair at once: the check that asked for it still runs when the check of the repair starts.
    await studio.repair(repaired);
    await studio.open('names');
    const answered = studio.call('chat:send', { text: 'Wie weit bist du?', step: 'startseite' });
    await until(async () => (await studio.sent()).length, 'the agent is at work');
    await studio.pick(1);
    assert.deepEqual(studio.said(), [REPAIR_TEXT]);
    await studio.open('chat');
    await answered;
    await until(async () => (await studio.sent()).some(isRepair), 'the agent hears of the variant');
    await until(() => studio.noted().length, 'the pick made again');
    await delay(500);
    assert.deepEqual(studio.noted(), ['Seite gewählt.']);
    assert.equal((await studio.sent()).filter(isRepair).length, 1);
  });

  test(`${one.id}: a pick refused while the agent works is repaired and made again after the person opened another page`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.open('names');
    const dir = await writeFurtherPage(studio, one);
    await studio.pick(1);
    await until(async () => (await studio.sent()).length, 'the agent hears of the start page');
    await until(() => studio.events.findLast(({ type }) => type === 'busy')?.busy === false, 'the start page');
    await studio.call('page:show', { pageId: 'team' });
    const startOf = () => studio.events.findLast(({ type }) => type === 'start');
    await until(() => startOf().pageId === 'team' && startOf().layoutRounds.length, 'the round of the other page');
    await studio.close('chat');
    await writeFile(join(dir, 'a.html'), one.further.replace('</h1>', '</h1><p>{{ fehlt }}</p>'));
    const answered = studio.call('chat:send', { text: 'Wie weit bist du?', step: 'startseite' });
    await until(async () => (await studio.sent()).some((text) => text.includes('Wie weit')), 'the agent is at work');
    await studio.pick(1, { id: 'a', pageId: 'team', text: 'Team gewählt.' });
    assert.equal(linesOf(studio, REPAIR_TEXT), 1);
    await studio.call('page:show', { pageId: 'start' });
    await studio.repair({ to: join(dir, 'a.html'), html: one.further });
    await studio.open('chat');
    await answered;
    await until(() => studio.noted().includes('Team gewählt.'), 'the pick made again');
    await delay(500);
    assert.deepEqual(studio.noted(), ['Seite gewählt.', 'Team gewählt.']);
    assert.equal((await studio.sent()).filter(isRepair).length, 1);
  });

  test(`${one.id}: a pick refused during the silent repair of a message still goes to the agent once and is made again`, async (t) => {
    const studio = await studioWith(t, one);
    await studio.open('chat');
    await studio.open('names');
    const dir = await writeFurtherPage(studio, one);
    await studio.pick(1);
    await until(async () => (await studio.sent()).length, 'the agent hears of the start page');
    await until(() => studio.events.findLast(({ type }) => type === 'busy')?.busy === false, 'the start page');
    await writeFile(join(dir, 'a.html'), one.further.replace('</h1>', '</h1><p>{{ fehlt }}</p>'));
    const questions = join(studio.folder, 'start/questions.json');
    await writeFile(questions, '{');
    const answered = studio.call('chat:send', { text: 'Wie weit bist du?', step: 'startseite' });
    const isSlip = (text) => text.includes('questions.json ist ungültig');
    await until(async () => (await studio.sent()).some(isSlip), 'the silent repair of the message');
    await studio.pick(1, { id: 'a', pageId: 'team', text: 'Team gewählt.' });
    assert.equal(linesOf(studio, REPAIR_TEXT), 1);
    await writeFile(questions, '{ "step": "startseite", "questions": [] }');
    await studio.repair({ to: join(dir, 'a.html'), html: one.further });
    await studio.open('slip');
    await answered;
    await until(() => studio.noted().includes('Team gewählt.') || studio.gaveUp(), 'the end of the repair');
    await delay(500);
    assert.deepEqual(studio.noted(), ['Seite gewählt.', 'Team gewählt.']);
    assert.equal(studio.gaveUp(), false);
    const repairs = (await studio.sent()).filter(isRepair);
    assert.equal(repairs.length, 1);
    assert.equal((await studio.sent()).filter(isSlip).length, 1);
  });

  for (const isFixed of [true, false])
    test(`${one.id}: a refused pick is not told as left out while its own repair runs, ${isFixed ? 'and is made again' : 'only once that failed'}`, async (t) => {
      const studio = await studioWith(t, one);
      const repaired = await breakVariant(studio);
      const named = await readFile(join(studio.folder, `${ROUND}1/seite.json`), 'utf8');
      await writeFile(
        join(studio.folder, `${ROUND}1/seite.json`),
        JSON.stringify({ ...JSON.parse(named), name: 'Erster Weg' }),
      );
      await studio.open('chat');
      await studio.open('names');
      await studio.open('beside');
      await studio.open('repair-of-pick.held');
      const beside = studio.call('chat:send', { key: 'daneben', text: BESIDE, step: 'startseite' });
      await until(async () => (await studio.sent()).some(isRepair), 'the silent repair of the other chat');
      await studio.pick(1);
      await until(async () => (await studio.sent()).filter(isRepair).length === 2, 'the repair of the pick');
      await studio.repair({});
      await beside;
      await delay(1_500);
      assert.equal(studio.gaveUp(), false, 'the repair of the pick still runs');
      await studio.repair(isFixed ? repaired : {});
      await studio.open('repair-of-pick');
      await until(() => studio.noted().length || studio.gaveUp(), 'the end of the repair');
      await delay(500);
      assert.deepEqual(studio.noted(), isFixed ? ['Seite gewählt.'] : []);
      assert.equal(studio.gaveUp(), !isFixed);
    });

  test(`${one.id}: a repaired pick waits for another chat at work and ends with it`, async (t) => {
    const studio = await studioWith(t, one);
    const repaired = await breakVariant(studio);
    await studio.open('chat');
    await studio.open('names');
    const beside = studio.call('chat:send', { key: 'daneben', text: BESIDE, step: 'startseite' });
    await until(async () => (await studio.sent()).some((text) => text.includes(BESIDE)), 'the other chat is at work');
    await studio.pick(1);
    await studio.repair(repaired);
    await delay(1_500);
    assert.deepEqual(studio.noted(), []);
    await studio.open('beside');
    await beside;
    await until(() => studio.noted().length, 'the pick made again');
    assert.deepEqual(studio.noted(), ['Seite gewählt.']);
  });

  test(`${one.id}: a repaired pick is free to take once the person stops the other chat at work`, async (t) => {
    const studio = await studioWith(t, one);
    const repaired = await breakVariant(studio);
    await studio.open('chat');
    await studio.open('names');
    void studio.call('chat:send', { key: 'daneben', text: BESIDE, step: 'startseite', messageId: 'zwei' });
    await until(async () => (await studio.sent()).some((text) => text.includes(BESIDE)), 'the other chat is at work');
    await studio.pick(1);
    await studio.repair(repaired);
    await until(async () => (await readFile(repaired.to, 'utf8')) === repaired.html, 'the variant is repaired');
    await until(
      async () => (await studio.call('chat:stop', { key: 'daneben', messageId: 'zwei' })).isStopped,
      'the stop, which waits for the check of the repair',
    );
    await until(() => linesOf(studio, REPAIRED_TEXT), 'the end of the repair');
    await studio.pick(1);
    assert.deepEqual(studio.noted(), ['Seite gewählt.']);
    assert.equal(linesOf(studio, REPAIRED_TEXT), 1);
    assert.equal((await studio.sent()).filter(isRepair).length, 1);
  });

  for (const phase of ['before the repair', 'during the repair'])
    test(`${one.id}: a refused pick is still repaired after the person stops its own chat ${phase}`, async (t) => {
      const studio = await studioWith(t, one);
      const repaired = await breakVariant(studio);
      await studio.open('names');
      void studio.call('chat:send', { text: 'Wie weit bist du?', step: 'startseite', messageId: 'eins' });
      await until(async () => (await studio.sent()).length, 'the agent is at work');
      await studio.pick(1);
      if (phase === 'during the repair') {
        await studio.open('chat');
        await until(async () => (await studio.sent()).some(isRepair), 'the agent hears of the variant');
      }
      assert.equal((await studio.call('chat:stop', { messageId: 'eins' })).isStopped, true);
      await studio.open('chat');
      await studio.repair(repaired);
      await until(() => linesOf(studio, REPAIRED_TEXT), 'the end of the repair');
      assert.deepEqual(studio.noted(), []);
      await studio.pick(1);
      assert.deepEqual(studio.noted(), ['Seite gewählt.']);
      assert.equal(linesOf(studio, REPAIRED_TEXT), 1);
    });

  test(`${one.id}: a refused pick the agent cannot repair is not made again`, async (t) => {
    const studio = await studioWith(t, one);
    await breakVariant(studio);
    await studio.open('chat');
    await studio.open('names');
    await studio.pick(1);
    await studio.repair({});
    await until(() => studio.gaveUp(), 'the end of the turn checks');
    assert.equal((await studio.sent()).filter(isRepair).length, 1);
    assert.equal(await readFile(join(studio.folder, `${ROUND}1/seite.html`), 'utf8'), BROKEN, 'its files stay');
    assert.deepEqual(await studio.ids(), { elements: [], components: [] });

    await studio.pick(1, { id: 'zweite' });
    assert.ok((await studio.ids()).elements.length);
    assert.equal(linesOf(studio, REPAIR_TEXT), 1);
  });

  test(`${one.id}: a stop does not start the repair of a pick again that the agent already failed`, async (t) => {
    const studio = await studioWith(t, one);
    await breakVariant(studio);
    await studio.repair({});
    await studio.open('chat');
    await studio.open('names');
    await studio.pick(1);
    await until(() => studio.gaveUp(), 'the end of the turn checks');
    await until(() => studio.events.findLast(({ type }) => type === 'busy')?.busy === false, 'the repair is over');
    for (const messageId of ['eins', 'zwei']) {
      await studio.close('chat');
      void studio.call('chat:send', { text: `Nachricht ${messageId}`, step: 'startseite', messageId });
      await until(async () => (await studio.sent()).some((text) => text.includes(messageId)), 'the agent is at work');
      assert.equal((await studio.call('chat:stop', { messageId })).isStopped, true);
      await studio.open('chat');
      await delay(1000);
      assert.equal((await studio.sent()).filter(isRepair).length, 1, `after the stop of ${messageId}`);
    }
    const told = studio.events.filter(({ type, text }) => type === 'error' && /ist nicht dabei/u.test(text));
    assert.equal(told.length, 1);
  });

  test(`${one.id}: a repaired pick waits for the person once they wrote something else meanwhile`, async (t) => {
    const studio = await studioWith(t, one);
    const repaired = await breakVariant(studio);
    await studio.open('chat');
    await studio.pick(1);
    const wish = studio.call('chat:send', { text: 'Mach die Überschrift kleiner.', step: 'startseite' });
    await studio.repair(repaired);
    await wish;
    await until(() => linesOf(studio, REPAIRED_TEXT), 'the end of the repair');
    await delay(500);
    assert.deepEqual(await studio.ids(), { elements: [], components: [] });
    assert.deepEqual(studio.noted(), []);
  });

  test(`${one.id}: the pick the person made during the repair stays`, async (t) => {
    const studio = await studioWith(t, one);
    const repaired = await breakVariant(studio);
    await studio.open('chat');
    await studio.open('names');
    await studio.pick(1);
    await studio.pick(1, { id: 'zweite', text: 'Zweite gewählt.' });
    await studio.repair(repaired);
    await until(
      async () => (await studio.sent()).some((text) => text.includes('Zweite gewählt.')),
      'the agent hears it',
    );
    await delay(1000);
    assert.deepEqual(studio.noted(), ['Zweite gewählt.']);
    assert.deepEqual(
      studio.said().filter((text) => text !== 'Gut.'),
      [REPAIR_TEXT],
    );
  });

  test(`${one.id}: a variant Studio cannot split changes nothing on the canvas until the agent repaired it, then it is free`, async (t) => {
    const studio = await studioWith(t, one);
    const answered = studio.call('chat:send', { text: 'Wie weit bist du?', step: 'startseite' });
    await until(async () => (await studio.sent()).length, 'the agent is at work');
    const repaired = await breakVariant(studio);
    await studio.open('chat');
    await answered;
    await until(async () => (await studio.sent()).some(isRepair), 'the agent hears of the variant');
    await delay(500);
    const [asked] = (await studio.sent()).filter(isRepair);
    assert.match(asked, /pages\/start\/layouts-round-1\/seite\.html/u);
    assert.doesNotMatch(asked, /zweite\.html/u);
    assert.doesNotMatch(asked, /Die Person hat die Variante/u);
    const unlikeShown = `${repaired.html}\n`;
    await studio.repair({ ...repaired, html: unlikeShown });
    await until(() => studio.events.findLast(({ type }) => type === 'busy')?.busy === false, 'the repair is over');
    const starts = studio.events.filter(({ type }) => type === 'start');
    const markedAt = starts.findIndex(({ changing }) => changing);
    assert.notEqual(markedAt, -1, 'the repair marks the variant');
    const [marked, ...lands] = starts.slice(markedAt);
    assert.deepEqual(
      marked.changing.map(({ drawn }) => drawn),
      [{ kind: null, round: 1, option: 'seite' }],
    );
    assert.deepEqual(
      { ...marked, changing: undefined },
      { ...starts[markedAt - 1], changing: undefined },
      'the repair shows only as a mark',
    );
    assert.equal(lands.length, 1, 'the repaired variant lands once');
    assert.equal(lands[0].changing, undefined);
    assert.equal(studio.isHeld(), false);
    assert.equal((await studio.sent()).filter(isRepair).length, 1);
    assert.deepEqual(
      studio.said().filter((text) => text !== 'Gut.'),
      [],
    );
    assert.deepEqual(await studio.ids(), { elements: [], components: [] });
  });
}
