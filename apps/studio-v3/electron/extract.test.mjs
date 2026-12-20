import assert from 'node:assert/strict';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { bitmapDiffOf, extractElements, liftSessionOf } from './extract.mjs';

const fixture = fileURLToPath(new URL('./fixtures/b1979-test-8/.ethlete/design/tomflix', import.meta.url));

const freeProductOf = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-extract-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(fixture, dir, { recursive: true });
  const round = join(dir, 'pages/start/layouts-round-2');
  await cp(join(round, 'stoebern.html'), join(dir, 'pages/start/page.html'));
  await cp(join(round, 'stoebern.css'), join(dir, 'pages/start/page.css'));
  await writeFile(join(dir, 'pages/start/page.json'), '{\n  "free": true\n}\n');

  return dir;
};

const bitmapOf = (width, height, value = 0) => ({ width, height, bitmap: Buffer.alloc(width * height * 4, value) });

test('extractElements keeps the page free when a frame would look different', async (t) => {
  const dir = await freeProductOf(t);
  const html = await readFile(join(dir, 'pages/start/page.html'), 'utf8');
  const look = async () => [
    { device: 'desktop', same: true },
    { device: 'phone', same: false },
  ];

  const result = await extractElements(dir, { look });

  assert.equal(result.state, 'refused');
  assert.match(result.reason, /Mobil/);
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'pages/start/page.json'), 'utf8')), { free: true });
  assert.equal(await readFile(join(dir, 'pages/start/page.html'), 'utf8'), html);
  assert.equal((await readdir(join(dir, 'pages/start'))).includes('extract'), false);
  await assert.rejects(readdir(join(dir, 'elements')));
});

test('bitmapDiffOf tolerates a few off pixels and refuses more or a size change', () => {
  const before = bitmapOf(100, 100);
  const few = bitmapOf(100, 100);
  few.bitmap[0] = 255;
  const many = bitmapOf(100, 100);
  many.bitmap.fill(255, 0, 4 * 10);

  assert.deepEqual(bitmapDiffOf(before, bitmapOf(100, 100, 5)), { same: true, pixels: 0, box: null });
  assert.deepEqual(bitmapDiffOf(before, few), { same: true, pixels: 1, box: { left: 0, top: 0, right: 0, bottom: 0 } });
  assert.deepEqual(bitmapDiffOf(before, many), {
    same: false,
    pixels: 10,
    box: { left: 0, top: 0, right: 9, bottom: 0 },
  });
  assert.equal(bitmapDiffOf(before, bitmapOf(100, 120)).same, false);
});

test('the lift session resolves a turn at its end and rejects it on a failed turn, an exit or the timeout', async () => {
  let onEvent;
  const sent = [];
  const lift = liftSessionOf(
    (listener) => {
      onEvent = listener;

      return { send: (text) => sent.push(text), stop: () => undefined };
    },
    { timeoutMs: 50 },
  );
  const first = lift.send('eins');
  onEvent({ type: 'turn-end', error: null });
  await first;
  const failed = lift.send('zwei');
  onEvent({ type: 'turn-end', error: 'kaputt' });
  await assert.rejects(failed, /kaputt/u);
  await assert.rejects(lift.send('drei'), /keine Antwort/u);
  onEvent({ type: 'exit', error: 'Der Agent wurde beendet (Code 1).' });
  await assert.rejects(lift.send('vier'), /beendet/u);
  assert.deepEqual(sent, ['eins', 'zwei', 'drei']);
});
