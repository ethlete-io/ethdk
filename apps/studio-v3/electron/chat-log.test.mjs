import assert from 'node:assert/strict';
import { mkdtemp, open, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readChatLog, writeChatLog } from './chat-log.mjs';

test('writeChatLog replaces the file instead of rewriting it in place', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-v3-chat-log-'));
  try {
    const path = join(folder, 'start', 'chat.json');
    const before = [{ kind: 'agent', id: 'a', text: 'first' }];
    writeChatLog(path, before);
    const reader = await open(path, 'r');
    try {
      writeChatLog(path, [...before, { kind: 'agent', id: 'b', text: 'x'.repeat(100_000) }]);
      const seen = JSON.parse(await reader.readFile('utf8'));
      assert.deepEqual(seen, before);
    } finally {
      await reader.close();
    }
    assert.equal((await readChatLog(path)).length, 2);
    assert.deepEqual(await readdir(join(folder, 'start')), ['chat.json']);
  } finally {
    await rm(folder, { recursive: true });
  }
});
