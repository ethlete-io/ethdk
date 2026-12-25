import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { waitFor } from './fixtures/canvas-app.mjs';
import { freePort } from './fixtures/free-port.mjs';
import { CASES, studioOf } from './fixtures/further-studio.mjs';
import { inMain } from './fixtures/in-main.mjs';

const NOTE = 'Der zweite Weg ist zu eng.';

test('a pick made while a message waits for its files shows at once and reaches the agent after it', async (t) => {
  const [one] = CASES;
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-held-order-'));
  const log = join(dir, 'turns.log');
  process.env.FAKE_AGENT_TURN_LOG = log;
  const inspect = await freePort();
  const studio = await studioOf(t, one, { args: [`--inspect=${inspect}`] }).finally(() =>
    t.after(async () => {
      delete process.env.FAKE_AGENT_TURN_LOG;
      await rm(dir, { recursive: true, force: true });
    }),
  );
  const { page } = studio;
  const chat = page.locator('et-chat-panel');
  const turns = async () => (await readFile(log, 'utf8').catch(() => '')).split('\n').filter(Boolean);
  await waitFor(async () => (await studio.boxes()).includes('r1:seite:desktop'), 'the open round', 60_000);

  await inMain(
    inspect,
    `(() => {
      const handlers = require('electron').ipcMain._invokeHandlers;
      const read = handlers.get('pictures:read');
      handlers.set('pictures:read', async (...request) => {
        await new Promise((resolve) => (globalThis.letFilesIn = resolve));
        return read(...request);
      });
      require('electron').dialog.showOpenDialog = async () => (${JSON.stringify({
        canceled: false,
        filePaths: [join(import.meta.dirname, 'fixtures/clip.webm')],
      })});
    })()`,
  );
  await studio.button('Dateien').click();
  await chat.getByText('Dateien kommen an …').waitFor({ timeout: 10_000 });
  await studio.say(NOTE);
  const before = (await turns()).length;
  assert.equal(await studio.read('pages/start/page.html').catch(() => null), null);
  await studio.take('r1:seite');
  const picked = () => studio.read('pages/start/page.html').catch(() => null);
  await waitFor(picked, 'the picked page before the files are there', 30_000);
  await page.waitForTimeout(2_000);
  const early = (await turns()).slice(before);
  await inMain(inspect, 'globalThis.letFilesIn()');
  const later = await waitFor(
    async () => {
      const all = (await turns()).slice(before);

      return all.some((turn) => turn.includes(NOTE)) && all.some((turn) => turn.includes('übernommen')) ? all : null;
    },
    'the message and the pick at the agent',
    30_000,
  );

  const at = (text) => later.findIndex((turn) => turn.includes(text));
  assert.ok(at(NOTE) < at('übernommen'), later.map((turn) => turn.slice(0, 200)).join('\n'));
  assert.equal(early.join().includes('übernommen'), false, 'the pick waits for the message');
});
