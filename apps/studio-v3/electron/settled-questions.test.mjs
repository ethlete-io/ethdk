import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmod, copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readChatLog } from './chat-log.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';
import { askAbout } from './fixtures/ask.mjs';
import { copySectionRound } from './fixtures/section-round.mjs';

const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

const until = async (check) => {
  for (let tries = 0; tries < 200; tries++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail('timed out');
};

const openStudio = (project, onEvent) => {
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => project },
    window: {
      isDestroyed: () => false,
      webContents: {
        on: () => undefined,
        send: (_channel, event) => {
          events.push(event);
          onEvent(event);
        },
      },
    },
  });

  return { call: (name, request) => handlers.get(name)({}, request), events, stop };
};

test('an adopt right after the turn ends leaves no question card, live or in chat.json', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-settled-'));
  const bin = join(dir, 'bin');
  const project = join(dir, 'project');
  const folder = join(project, '.ethlete', 'design', 'frischling');
  await mkdir(bin);
  await mkdir(join(folder, 'start'), { recursive: true });
  await mkdir(join(folder, 'pages', 'start'), { recursive: true });
  await writeFile(join(folder, 'product.json'), '{ "name": "Frischling" }');
  await copyFile(fixture('page.json'), join(folder, 'pages', 'start', 'page.json'));
  copySectionRound('header-round-1', join(folder, 'pages', 'start', 'header-round-1'));
  askAbout(folder, ['header']);
  await writeFile(
    join(bin, 'claude'),
    `#!/usr/bin/env node
const { copyFileSync, readFileSync } = require('node:fs');
let turns = 0;
process.stdin.on('data', () => {
  if (++turns > 1) return;
  copyFileSync(${JSON.stringify(fixture('questions.json'))}, 'start/questions.json');
  process.stdout.write(readFileSync(${JSON.stringify(fixture('agent-reply.jsonl'))}, 'utf8'));
});
setInterval(() => undefined, 1000);
`,
  );
  await chmod(join(bin, 'claude'), 0o755);
  const previous = { path: process.env.PATH, project: process.env.STUDIO_V3_PROJECT };
  process.env.PATH = `${bin}:${previous.path}`;
  process.env.STUDIO_V3_PROJECT = project;

  let adopted = null;
  let armed = false;
  let adoptedAt = 0;
  const adoptNow = () => {
    adoptedAt = studio.events.length;

    return studio.call('option:adopt', {
      key: 'frischling',
      productId: 'frischling',
      step: 'startseite',
      section: 'header',
      round: 1,
      id: 'b',
      text: 'Kopf übernommen.',
    });
  };
  const studio = openStudio(dir, (event) => {
    if (armed && event.type === 'busy' && !event.busy && !adopted) adopted = adoptNow();
  });
  try {
    armed = true;
    await studio.call('chat:send', { key: 'frischling', productId: 'frischling', text: 'Start' });
    await until(() => adopted);
    await adopted;
    await new Promise((resolve) => setTimeout(resolve, 600));

    const shown = studio.events
      .slice(adoptedAt)
      .reduce((cards, event) => (event.type === 'questions' ? cards + 1 : event.type === 'settled' ? 0 : cards), 0);

    assert.equal(shown, 0);
    assert.equal(
      (await readChatLog(join(folder, 'start', 'chat.json'))).filter((item) => item.kind === 'questions').length,
      0,
    );

    studio.stop();
    const reopened = openStudio(dir, () => undefined);
    try {
      await reopened.call('product:watch', { key: 'frischling', productId: 'frischling' });

      assert.equal(reopened.events.filter((event) => event.type === 'questions').length, 0);
    } finally {
      reopened.stop();
    }
  } finally {
    studio.stop();
    process.env.PATH = previous.path;
    if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous.project;
    await rm(dir, { recursive: true });
  }
});
