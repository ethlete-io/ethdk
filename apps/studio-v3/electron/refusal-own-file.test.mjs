import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { registerStudioIpc } from './studio-ipc.mjs';

const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

const FAKE_AGENT = `#!/usr/bin/env node
let turns = 0;
const emit = (value) => process.stdout.write(JSON.stringify(value) + '\\n');
process.stdin.on('data', () => {
  turns += 1;
  const id = 'msg_' + turns;
  emit({ type: 'stream_event', event: { type: 'message_start', message: { id } } });
  emit({ type: 'assistant', message: { id, content: [{ type: 'text', text: 'Verstanden.' }] } });
  emit({ type: 'result', subtype: 'success', is_error: false, result: 'Verstanden.' });
});
setInterval(() => undefined, 1000);
`;

const waitFor = async (check, what, ms = 20_000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
};

async function studioRun(prepare, body) {
  const root = mkdtempSync(join(tmpdir(), 'studio-v3-own-file-'));
  after(() => rmSync(root, { recursive: true, force: true }));
  const design = join(root, '.ethlete', 'design');
  const productDir = join(design, 'sdk');
  mkdirSync(join(productDir, 'start'), { recursive: true });
  writeFileSync(join(productDir, 'product.json'), JSON.stringify({ name: 'sdk' }));
  writeFileSync(join(design, 'config.json'), JSON.stringify({ products: { sdk: { base: '@ethlete/components' } } }));
  prepare(productDir);
  const bin = join(root, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'claude'), FAKE_AGENT);
  chmodSync(join(bin, 'claude'), 0o755);
  const previous = { path: process.env.PATH, project: process.env.STUDIO_V3_PROJECT };
  process.env.PATH = `${bin}:${previous.path}`;
  process.env.STUDIO_V3_PROJECT = root;
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => join(root, 'user-data') },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_channel, event) => events.push(event) },
    },
  });
  try {
    await handlers.get('product:watch')({}, { key: 'a', productId: 'sdk' });
    await body({ productDir, events, handlers });
  } finally {
    stop();
    process.env.PATH = previous.path;
    if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous.project;
  }
}

const linesOf = (events, type) => events.filter((event) => event.type === type).map((event) => event.text);

test('the give-up error leaves the chat with its refusal once the file is valid', async () => {
  await studioRun(
    (productDir) => {
      mkdirSync(join(productDir, 'data'));
      writeFileSync(join(productDir, 'data/news.json'), '{');
    },
    async ({ productDir, events, handlers }) => {
      await waitFor(() => linesOf(events, 'error').some((text) => /Datensatz|Datei/u.test(text)), 'the refusal');
      await handlers.get('chat:answer')({}, { key: 'a', productId: 'sdk', answers: {}, text: 'Hallo' });
      await waitFor(
        () => linesOf(events, 'error').some((text) => text.includes('auch nach mehreren Versuchen')),
        'the give-up error',
        60_000,
      );
      const errors = linesOf(events, 'error');
      cpSync(fixture('cut-text-data/news.json'), join(productDir, 'data/news.json'));
      await waitFor(() => errors.every((text) => linesOf(events, 'resolved').includes(text)), 'every error resolved');
    },
  );
});

test('a refusal of a layout round stays while the round is invalid, also once its page.json exists', async () => {
  await studioRun(
    (productDir) => {
      mkdirSync(join(productDir, 'pages/about'), { recursive: true });
      writeFileSync(join(productDir, 'pages/about/layouts-round-2.json'), '{');
    },
    async ({ productDir, events }) => {
      await waitFor(() => linesOf(events, 'error').length > 0, 'the refusal');
      cpSync(fixture('video-logo-page.json'), join(productDir, 'pages/about/page.json'));
      await new Promise((resolve) => setTimeout(resolve, 2500));
      assert.deepEqual(linesOf(events, 'resolved'), []);
    },
  );
});
