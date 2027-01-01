import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join, relative } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { completeJsonlLines } from '../jsonl-lines.mjs';
import { shownProjectOf } from '../shown-copy.mjs';
import { registerStudioIpc } from '../studio-ipc.mjs';
import { agentsEnded } from './agents-ended.mjs';
import { copyOfCase } from './case-dir.mjs';

const PAGES = fileURLToPath(new URL('./split-pages', import.meta.url));

export const CASE = {
  id: 'lagerleitstand',
  component: 'kennzahl',
  section: 'kennzahlen',
  further:
    '<main><section data-section="team" data-name="Team"><h1>Schicht</h1><p>Früh und spät</p></section></main>',
};
export const CASES = [
  CASE,
  {
    id: 'tischlerei',
    component: 'frage',
    section: 'fragen',
    further: '<section data-section="team" data-name="Team"><h1>Werkstatt</h1><p>Sechs Leute</p></section>',
  },
];
export const ROUND = 'pages/start/layouts-round-';

// Workaround: Node fires a timer with a longer delay, also Infinity, after 1 ms.
const NO_LIMIT_MS = 2 ** 31 - 1;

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
process.on('SIGTERM', async () => {
  if (fs.existsSync(path.join(dir, 'slow-end'))) await new Promise((resolve) => setTimeout(resolve, 1000));
  log({ kind, end: true });
  process.exit(0);
});
process.stdin.setEncoding('utf8').on('data', async (chunk) => {
  for (const line of chunk.split('\\n').filter(Boolean)) {
    const text = JSON.parse(line).message.content;
    const said = JSON.stringify(text);
    const isStates = said.includes('Draw the states of') || said.includes('This is missing in your answer');
    kind = said.includes('Give names to the building blocks') ? 'names' : isStates ? 'states' : 'chat';
    log({ kind, text: JSON.stringify(text) });
    await gate(kind === 'states' ? 'states-open' : kind);
    if (kind === 'states') {
      const isAgain = said.includes('This is missing in your answer');
      return reply(fs.readFileSync(path.join(dir, isAgain ? 'states-again.txt' : 'states.txt'), 'utf8'));
    }
    reply(kind === 'chat' ? 'Gut.' : fs.readFileSync(path.join(dir, 'answer.txt'), 'utf8'));
  }
});
setInterval(() => undefined, 1000);
`;

export const until = async (check, what) => {
  for (let tries = 0; tries < 800; tries++) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail(`timed out: ${what}`);
};

export const studioWith = async (t, { id, component, section, answer, prepare = () => undefined, more = {} }) => {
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
  const host = {
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => dir },
    namesLimitMs: NO_LIMIT_MS,
    ...more,
    window: {
      isDestroyed: () => false,
      webContents: {
        on: () => undefined,
        send: (_name, event) => {
          events.push(event);
          if (event.type === 'states-asked' && event.asked) call('canvas:named-states', { id: event.id, missing: [] });
        },
      },
    },
  };
  let end = registerStudioIpc(host);
  const stop = () => end();
  const closed = async () => {
    await stop();
    await agentsEnded();
  };
  const endings = [];
  t.after(async () => {
    for (const release of endings) release();
    await closed();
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
    project,
    userData: dir,
    events,
    logged,
    stop,
    /** Calls `release` before the end of the test closes Studio, also after a failed assertion. */
    beforeEnd: (release) => endings.push(release),
    /** Closes Studio and resolves once its agents have ended too. */
    closed,
    restart: async () => {
      await closed();
      end = registerStudioIpc(host);
      await call('product:watch');
    },
    open: (name) => writeFile(join(dir, name), ''),
    close: (name) => rm(join(dir, name)),
    answerWith: (answer) => writeFile(join(dir, 'answer.txt'), JSON.stringify(answer)),
    answer: (names) => writeFile(join(dir, 'answer.txt'), JSON.stringify({ names, same: [] })),
    asked: async () => (await lines()).filter(({ kind, end }) => kind === 'names' && !end),
    ended: async () => (await lines()).filter(({ kind, end }) => kind === 'names' && end),
    states: async () => (await lines()).filter(({ kind, end }) => kind === 'states' && !end),
    statesWith: (states, name = 'states.txt') => writeFile(join(dir, name), JSON.stringify({ states })),
    chats: async () => (await lines()).filter(({ kind, end }) => kind === 'chat' && !end),
    call,
    pick: (round, more = {}) =>
      call('option:adopt', { step: 'startseite', round, id: 'seite', text: 'Seite gewählt.', ...more }),
    ids: async () => ({ elements: await ids('elements'), components: await ids('components') }),
    isNamed: async () =>
      (await ids('components')).includes('neuer-name') && (await ids('elements')).includes('neuer-bereich'),
    /** Waits until the person can see round `round` of page `pageId`. */
    untilShown: (pageId, round) => {
      const own = join(folder, `pages/${pageId}/layouts-round-${round}`);
      const copy = join(shownProjectOf(dir, project), relative(project, own));
      const namesOf = async (path) => (await readdir(path).catch(() => [])).filter((name) => name.startsWith('seite.'));

      return until(
        async () =>
          (await Promise.all([own, copy].map(namesOf)))
            .map((names) => names.sort().join())
            .every((names, _, [first]) => names && names === first),
        `round ${round} of ${pageId} in the shown copy`,
      );
    },
    chatIdle: () => events.some(({ type, busy }) => type === 'busy' && !busy),
  };
};

