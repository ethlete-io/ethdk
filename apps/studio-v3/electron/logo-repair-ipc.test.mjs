import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { registerStudioIpc } from './studio-ipc.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const readable =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h10v10z" fill="#123456"/></svg>';
const FILE = 'start/logo-round-1-a.svg';

const CASES = [
  {
    id: 'steuerkanzlei',
    text: 'Eine Kanzlei für Steuern.',
    svg: readable.replace('<path', '<linearGradient id="g"/><path'),
    error: `${FILE} ist ungültig: <linearGradient> ist nicht erlaubt`,
  },
  {
    id: 'messgeraet',
    text: 'Anzeige für Sensoren in der Halle.',
    svg: readable.replace('<path', '<path onclick="x()"'),
    error: `${FILE} ist ungültig: <path> darf kein Attribut "onclick" haben`,
  },
];

const studioOf = async (t, { id, text, svg }) => {
  const project = await mkdtemp(join(here, '.logo-repair-'));
  const folder = join(project, '.ethlete/design', id);
  const bin = join(project, 'bin');
  const log = join(project, 'turns.log');
  const events = [];
  const previous = { ...process.env };
  const opened = {};
  t.after(async () => {
    await opened.stop?.();
    process.env = previous;
    await rm(project, { recursive: true, force: true });
  });
  await mkdir(join(folder, 'start'), { recursive: true });
  await mkdir(bin);
  await writeFile(join(folder, 'product.json'), JSON.stringify({ name: id }));
  await writeFile(join(folder, 'start/brief.json'), JSON.stringify({ idea: text, wishes: [] }));
  await writeFile(join(folder, 'start/questions.json'), JSON.stringify({ step: 'fragen', questions: [] }));
  const { logos } = JSON.parse(await readFile(join(here, 'fixtures/logo-round-1.json'), 'utf8'));
  const round = {
    note: 'Erste Zeichen',
    replies: ['Ruhiger'],
    logos: ['a', 'b'].map((choice, at) => ({ ...logos[at], id: choice, recommended: !at })),
  };
  const drawn = {
    'start/questions.json': JSON.stringify({ step: 'logo', questions: [] }),
    'start/logo-round-1.json': JSON.stringify(round),
    ...Object.fromEntries(['a', 'a-small', 'b', 'b-small'].map((name) => [`start/logo-round-1-${name}.svg`, readable])),
    [FILE]: svg,
  };
  await writeFile(
    join(bin, 'claude'),
    `#!${process.execPath}
const { appendFileSync, writeFileSync } = require('node:fs');
let turns = 0;
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  appendFileSync(${JSON.stringify(log)}, JSON.stringify(JSON.parse(line).message.content) + '\\n');
  const files = turns++ ? { ${JSON.stringify(FILE)}: ${JSON.stringify(readable)} } : ${JSON.stringify(drawn)};
  for (const [file, value] of Object.entries(files)) writeFileSync(require('node:path').join(${JSON.stringify(folder)}, file), value);
  const say = 'Fertig.';
  process.stdout.write(JSON.stringify({ type: 'assistant', message: { id: String(turns), content: [{ type: 'text', text: say }] } }) + '\\n');
  process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: say }) + '\\n');
});
`,
    { mode: 0o755 },
  );
  Object.assign(process.env, {
    PATH: `${bin}:${process.env.PATH}`,
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_RECORD: '',
  });
  const handlers = new Map();
  opened.stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    app: { getPath: () => project },
    dialog: {},
    window: { isDestroyed: () => false, webContents: { send: (_name, event) => events.push(event) } },
  });
  const call = (name, body) => handlers.get(name)({}, { key: id, productId: id, step: 'fragen', ...body });
  await call('product:watch', {});

  return {
    call,
    events,
    turns: async () =>
      (await readFile(log, 'utf8').catch(() => ''))
        .split('\n')
        .filter(Boolean)
        .map((one) => JSON.parse(one)),
  };
};

for (const one of CASES) {
  test(`${one.id}: the agent that drew the first logos hears of the one Studio cannot read, once`, async (t) => {
    const { call, events, turns } = await studioOf(t, one);
    await call('chat:send', { text: one.text, messageId: 'eins' });
    const logoShown = () => events.findLast(({ type }) => type === 'start')?.logoSvgs?.['1:a'];
    for (let tries = 0; tries < 250 && !logoShown(); tries++) await delay(40);
    const told = (await turns()).filter((text) => text.includes(one.error));
    assert.equal(told.length, 1);
    assert.ok(logoShown());
    assert.deepEqual(
      events.filter(({ type }) => type === 'error').map(({ text }) => text),
      [],
    );
  });
}
