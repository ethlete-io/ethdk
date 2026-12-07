import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { reportLateWrites } from './late-writes.mts';

const settle = (ms: number) => new Promise((done) => setTimeout(done, ms));

const watched = () => {
  const dir = mkdtempSync(join(tmpdir(), 'late-writes-'));
  const watcher = new EventEmitter();
  const changes: string[] = [];

  watcher.on('change', (file: string) => changes.push(file));
  reportLateWrites(watcher, (file) => file.startsWith(dir), 20);

  return { dir, watcher, changes, [Symbol.dispose]: () => rmSync(dir, { recursive: true, force: true }) };
};

test('reports a rewrite the watcher swallowed after a reported write', async () => {
  using setup = watched();
  const file = join(setup.dir, 'direction.component.ts');

  writeFileSync(file, 'first');
  setup.watcher.emit('change', file);
  writeFileSync(file, 'second write');
  await settle(60);

  assert.deepEqual(setup.changes, [file, file]);
});

test('adds no change for a single write', async () => {
  using setup = watched();
  const file = join(setup.dir, 'direction.component.ts');

  writeFileSync(file, 'first');
  setup.watcher.emit('add', file);
  setup.watcher.emit('change', file);
  await settle(60);

  assert.deepEqual(setup.changes, [file]);
});

test('ignores files outside the watched folder', async () => {
  using setup = watched();
  const outside = mkdtempSync(join(tmpdir(), 'late-writes-outside-'));
  const file = join(outside, 'main.ts');

  writeFileSync(file, 'first');
  setup.watcher.emit('change', file);
  writeFileSync(file, 'second write');
  await settle(60);
  rmSync(outside, { recursive: true, force: true });

  assert.deepEqual(setup.changes, [file]);
});
