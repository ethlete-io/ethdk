import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { adoptOption } from './adopt.mjs';
import { writeSplitPage } from './fixtures/split-page.mjs';
import { storeBase } from './sdk-base.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';
import { undoIdOf } from './undo.mjs';

const SOURCE = fileURLToPath(new URL('./fixtures/split-pages/tischlerei', import.meta.url));
const COLORS = 'foundations/colors';
const LIGHT = {
  background: '#f7f1e8',
  surface: '#efe6da',
  border: '#d8cbbb',
  text: '#2a1d16',
  textMuted: '#5c4a3f',
};
const direction = JSON.parse(await readFile(new URL('./fixtures/direction-glass.json', import.meta.url), 'utf8'));
const glass = JSON.parse(await readFile(new URL('./fixtures/colors-round-glass.json', import.meta.url), 'utf8'));
const [dark, other] = glass.palettes;
const light = { ...other, colors: { ...other.colors, ...LIGHT } };

/** Notes every message in `log` and answers it. */
const fakeClaude = (log) => `#!${process.execPath}
const fs = require('node:fs');
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  for (const line of chunk.split('\\n').filter(Boolean)) {
    fs.appendFileSync(${JSON.stringify(log)}, line + '\\n');
    const say = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
    say({ type: 'assistant', message: { id: 'msg-' + Date.now(), content: [{ type: 'text', text: 'Fertig.' }] } });
    say({ type: 'result', is_error: false, duration_ms: 1, result: 'Fertig.' });
  }
});
`;

const until = async (check, what) => {
  for (let tries = 0; tries < 800; tries++) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail(`timed out: ${what}`);
};

const productIn = async (root) => {
  const folder = join(root, 'a');
  await cp(SOURCE, folder, { recursive: true });
  await rm(join(folder, COLORS), { recursive: true });
  await mkdir(join(folder, 'start'), { recursive: true });
  await writeFile(join(folder, 'start', 'direction.json'), JSON.stringify({ round: 1, ...direction }));
  await writeFile(join(folder, 'start', 'colors-round-1.json'), JSON.stringify({ ...glass, palettes: [dark, light] }));
  await writeSplitPage(folder);
  await storeBase(root, 'a', 'sdk');
  await adoptOption(folder, { step: 'farben', round: 1, id: dark.id });

  return folder;
};

const studioWith = async (t) => {
  const project = await mkdtemp(join(tmpdir(), 'studio-v3-themes-told-'));
  const folder = await productIn(join(project, '.ethlete', 'design'));
  const bin = join(project, 'bin');
  const log = join(project, 'messages.jsonl');
  await mkdir(bin);
  await writeFile(join(bin, 'claude'), fakeClaude(log), { mode: 0o755 });
  await writeFile(join(project, 'studio-v3-agent.json'), JSON.stringify({ cli: 'claude' }));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_RECORD: '',
    STUDIO_V3_AGENT_LOG: '',
    CLAUDE_CONFIG_DIR: join(project, 'claude-config'),
  });
  for (const level of ['error', 'info']) t.mock.method(console, level, () => undefined);
  const events = [];
  const stops = [];
  const open = async () => {
    const handlers = new Map();
    stops.push(
      registerStudioIpc({
        ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
        dialog: {},
        app: { getPath: () => project },
        window: {
          isDestroyed: () => false,
          webContents: { on: () => undefined, send: (_name, event) => events.push(event) },
        },
      }),
    );
    const call = (channel, more) => handlers.get(channel)({}, { key: 'a', productId: 'a', ...more });
    await call('product:watch');

    return call;
  };
  t.after(async () => {
    for (const stop of stops) await stop();
    process.env = previous;
    await rm(project, { recursive: true, force: true, maxRetries: 5 });
  });
  const messages = () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []);
  /** What the agent reads of `text` once `act` has sent it. */
  const told = async (text, act) => {
    const seen = messages().length;
    const from = events.length;
    await act();
    const found = () =>
      messages()
        .slice(seen)
        .find((message) => message.includes(text));
    await until(
      () => found() && events.slice(from).findLast(({ type }) => type === 'busy')?.busy === false,
      `the turn of "${text}"`,
    );

    return JSON.stringify(JSON.parse(found()).message.content);
  };

  return { folder, open, stops, told };
};

const factsIn = (message) => message.match(/surface levels for `etProvideSurface`: `[\w-]+`/gu) ?? [];
const DARK = ['surface levels for `etProvideSurface`: `dark`'];
const LIT = ['surface levels for `etProvideSurface`: `light`'];

test('an open session is told once that the levels have other names, after a pick, its undo and a restart', async (t) => {
  const { folder, open, stops, told } = await studioWith(t);
  let call = await open();
  const send = (text) => told(text, () => call('chat:send', { text }));

  assert.deepEqual(factsIn(await send('Erste Nachricht.')), DARK);
  assert.deepEqual(factsIn(await send('Zweite Nachricht.')), []);

  await told('Palette gewählt.', () =>
    call('option:adopt', { step: 'farben', round: 1, id: light.id, text: 'Palette gewählt.' }),
  );
  await stops.pop()();
  call = await open();
  assert.deepEqual(factsIn(await send('Nach der Palette.')), LIT);
  assert.deepEqual(factsIn(await send('Noch eine.')), []);

  const undone = () => call('change:undo', { id });
  const id = await undoIdOf(folder, 'start');
  assert.deepEqual(factsIn(await told('Rückgängig gemacht: Palette gewählt.', undone)), DARK);
  assert.deepEqual(factsIn(await send('Danach.')), []);
});

test('a step back over a palette names the file of the levels once, with the levels of now', async (t) => {
  const { open, told } = await studioWith(t);
  const call = await open();
  const send = (text) => told(text, () => call('chat:send', { text }));
  await send('Erste Nachricht.');
  await told('Palette gewählt.', () =>
    call('option:adopt', { step: 'farben', round: 1, id: light.id, text: 'Palette gewählt.' }),
  );
  await send('Nach der Palette.');

  await call('state:undo');
  const message = await send('Nach dem Schritt.');
  assert.match(message, /^"Studio hat den Stand gewechselt\. Anders als zuletzt: .*Lies sie neu\.\\n\\nJetzt gilt /u);
  assert.deepEqual(factsIn(message), DARK);
  assert.equal(message.split('foundations/colors/themes.ts').length, 2);
});
