import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { expireCopies, expireHandoffs } from './expire-copies.mjs';

const old = (Date.now() - 8 * 24 * 60 * 60 * 1000) / 1000;

const tempFor = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'expire-copies-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

const age = (path, at = old) => {
  utimesSync(path, at, at);
  return path;
};

test('expireCopies keeps an old entry a running process uses as its cwd or names on its command line', (t) => {
  const root = tempFor(t);
  const [cwd, arg, free] = ['cwd', 'arg', 'free'].map((name) => {
    mkdirSync(join(root, name));
    return age(join(root, name));
  });

  assert.deepEqual(expireCopies({ root, running: [cwd, '--out', join(arg, 'tomflix')] }), [free]);
  assert.deepEqual([cwd, arg].map(existsSync), [true, true]);
});

test('expireCopies ignores a missing root', () => {
  assert.deepEqual(expireCopies({ root: join(tmpdir(), 'expire-copies-missing'), running: [] }), []);
});

test('expireHandoffs deletes old handoffs and agent results, never the agent-results dir itself', (t) => {
  const handoffs = tempFor(t);
  const results = join(handoffs, 'agent-results');
  mkdirSync(results);
  const oldHandoff = join(handoffs, 'builder-old.md');
  const liveHandoff = join(handoffs, 'builder-live.md');
  const oldResult = join(results, 'b1-result.md');
  for (const file of [oldHandoff, liveHandoff, oldResult]) writeFileSync(file, '');
  [oldHandoff, oldResult].forEach((file) => age(file));
  age(results);

  assert.deepEqual(expireHandoffs(handoffs, { running: [] }).sort(), [oldHandoff, oldResult].sort());
  assert.deepEqual([results, liveHandoff].map(existsSync), [true, true]);
});
