import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { registerStudioIpc } from './studio-ipc.mjs';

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
    await stop();
    process.env.PATH = previous.path;
    if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous.project;
  }
}

const linesOf = (events, type) => events.filter((event) => event.type === type).map((event) => event.text);

test('a refused file the agent does not repair gives one give-up line and no refusal line', async () => {
  await studioRun(
    (productDir) => {
      mkdirSync(join(productDir, 'data'));
      writeFileSync(join(productDir, 'data/news.json'), '{');
    },
    async ({ events, handlers }) => {
      await handlers.get('chat:answer')({}, { key: 'a', productId: 'sdk', answers: {}, text: 'Hallo' });
      await waitFor(() => linesOf(events, 'error').length > 0, 'the give-up line', 60_000);
      await new Promise((resolve) => setTimeout(resolve, 2500));
      assert.deepEqual(linesOf(events, 'error'), [
        'Studio hat eine Änderung des Agenten nicht übernommen; es bleibt, wie es war.',
      ]);
    },
  );
});
