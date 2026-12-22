import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { copyOfCase } from './fixtures/case-dir.mjs';
import { completeJsonlLines } from './jsonl-lines.mjs';
import { REPAIR_FAILED_TEXT, REPAIR_TEXT, REPAIRED_TEXT } from './pick-repair.mjs';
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
    log({ kind });
    if (kind === 'chat') fs.appendFileSync(path.join(dir, 'chat.jsonl'), JSON.stringify(text) + '\\n');
    if (kind === 'chat' && JSON.stringify(text).includes('nicht in Bausteine zerlegen')) {
      await gate('repair');
      const { to, html } = JSON.parse(fs.readFileSync(path.join(dir, 'repair'), 'utf8'));
      if (to) fs.writeFileSync(to, html);
    }
    await gate(kind);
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
    repair: (file) => writeFile(join(dir, 'repair'), JSON.stringify(file)),
    sent: async () => (await readFile(join(dir, 'chat.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean),
    said: () => events.filter(({ type }) => type === 'text').map(({ text }) => text),
    open: (name) => writeFile(join(dir, name), ''),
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
const isRepair = (text) => text.includes('nicht in Bausteine zerlegen');

for (const one of CASES)
  for (const isFixed of [true, false])
    test(`${one.id}: a refused pick gets one repair turn, which ${isFixed ? 'works' : 'fails'}`, async (t) => {
      const studio = await studioWith(t, one);
      const path = join(studio.folder, `${ROUND}1/seite.html`);
      const html = await readFile(path, 'utf8');
      for (const ending of ['html', 'css', 'component.ts', 'json'])
        await cp(join(studio.folder, `${ROUND}1/seite.${ending}`), join(studio.folder, `${ROUND}1/zweite.${ending}`));
      await writeFile(path, BROKEN);
      await studio.open('chat');
      await studio.open('names');
      await studio.pick(1);

      assert.deepEqual(studio.said(), [REPAIR_TEXT]);
      assert.deepEqual(await studio.ids(), { elements: [], components: [] });
      await studio.repair(isFixed ? { to: path, html } : {});
      await until(() => studio.said().length > 1, 'the end of the repair');
      assert.equal(studio.said()[1], isFixed ? REPAIRED_TEXT : REPAIR_FAILED_TEXT);
      await delay(500);
      // The turn check asks again for a variant that is still refused, as often as for any round finding.
      assert.equal((await studio.sent()).filter(isRepair).length, isFixed ? 1 : 3);

      await studio.pick(1, isFixed ? {} : { id: 'zweite' });
      assert.ok((await studio.ids()).elements.length);
      assert.equal(studio.said().filter((text) => text === REPAIR_TEXT).length, 1);
    });
