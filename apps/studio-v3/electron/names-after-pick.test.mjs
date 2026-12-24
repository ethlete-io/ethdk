import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { namesAfterPickOf } from './names-after-pick.mjs';
import { serialized } from './queue.mjs';
import { splitOf } from './split-start-page.mjs';

const card = (text) => `<li class="tile"><h3>${text}</h3><p>${text} it</p></li>`;
const PAGE = {
  html: `<section data-section="one" data-name="One"><ul>${card('a')}${card('b')}</ul></section>`,
  css: '.tile { color: red; }',
};
const NAMES = JSON.stringify({ names: { 'components/tile': 'Neuer Name' }, same: [] });

const spawn = ({ onEvent }) => ({
  send: () => {
    onEvent({ type: 'text', id: 'names', text: NAMES });
    onEvent({ type: 'turn-end', error: null });
  },
  stop: () => undefined,
});

test('names whose write waits behind a message in the queue wait for the turn of that message', async (t) => {
  t.mock.method(console, 'info', () => undefined);
  const folder = await mkdtemp(join(tmpdir(), 'studio-names-after-pick-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const split = splitOf(PAGE);
  for (const [path, text] of Object.entries(split.files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true });
    await writeFile(join(folder, path), text);
  }
  const isNamed = () => existsSync(join(folder, 'components/neuer-name'));
  const written = Promise.withResolvers();
  const refused = Promise.withResolvers();
  let isOpen = false;
  let asked = 0;
  const names = namesAfterPickOf({ spawnOf: () => spawn, running: new Set(), tracked: (write) => write() });
  names.start(folder, {
    productId: 'laden',
    handed: Promise.resolve(),
    picked: { split, round: null },
    isTurnOpen: async () => {
      if (++asked === 1) void serialized(folder, () => (isOpen = true));
      else refused.resolve();

      return asked > 1 && isOpen;
    },
    onWritten: () => written.resolve(),
  });
  await Promise.race([refused.promise, written.promise]);
  await serialized(folder, () => undefined);
  assert.ok(!isNamed(), 'the turn is still open');

  isOpen = false;
  await Promise.race([written.promise, delay(10_000, null, { ref: false })]);
  assert.ok(isNamed());
});
