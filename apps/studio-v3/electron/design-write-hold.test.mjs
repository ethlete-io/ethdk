import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { holdDesignWrites } from '../design-write-hold.mts';

const watchOf = async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'studio-write-hold-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const product = join(root, '.ethlete/design/produkt');
  await mkdir(join(product, 'start'), { recursive: true });
  const watcher = new EventEmitter();
  const [sent, replaced] = [[], []];
  for (const event of ['add', 'change', 'unlink'])
    watcher.on(event, (file) => sent.push(`${event} ${file.slice(product.length + 1)}`));
  holdDesignWrites(watcher, { replaced: async (file) => replaced.push(file.slice(product.length + 1)) });

  return {
    sent,
    replaced,
    journal: join(product, 'start/replacing.json'),
    emit: (event, file) => watcher.emit(event, join(product, file)),
  };
};

test('a design change outside a replacing write goes on at once', async (t) => {
  const { sent, emit } = await watchOf(t);
  emit('change', 'pages/start/page.html');
  assert.deepEqual(sent, ['change pages/start/page.html']);
});

test('the changes of a replacing write go on together after it, sources first, a replaced template not at all', async (t) => {
  const { sent, replaced, journal, emit } = await watchOf(t);
  await writeFile(journal, '{}');
  emit('change', 'pages/start/page.html');
  emit('add', 'elements/neu/neu.html');
  emit('unlink', 'elements/alt/alt.component.ts');
  emit('change', 'elements/bleibt/bleibt.html');
  await sleep(300);
  assert.deepEqual(sent, []);
  emit('change', 'pages/start/page.component.ts');
  await rm(journal);
  await sleep(400);
  assert.deepEqual(replaced, ['pages/start/page.html']);
  assert.deepEqual(sent, [
    'unlink elements/alt/alt.component.ts',
    'change pages/start/page.component.ts',
    'add elements/neu/neu.html',
    'change elements/bleibt/bleibt.html',
  ]);
});

test('a journal that never goes holds the canvas for five seconds only', async (t) => {
  const { sent, journal, emit } = await watchOf(t);
  await writeFile(journal, '{}');
  emit('change', 'elements/neu/neu.html');
  await sleep(5_300);
  assert.deepEqual(sent, ['change elements/neu/neu.html']);
});
