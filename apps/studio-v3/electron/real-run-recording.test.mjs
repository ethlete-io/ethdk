import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { constants } from 'node:buffer';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { recordingFrom } from '../e2e/real-run-steps.mjs';

test('a recording longer than the longest string is read, only what came after the start of the step', async (t) => {
  const record = await mkdtemp(join(tmpdir(), 'studio-recording-'));
  t.after(() => rm(record, { recursive: true, force: true }));
  const run = join(record, '2026-01-01');
  mkdirSync(run);
  const add = (name, entry) => appendFileSync(join(run, `${name}.jsonl`), `${JSON.stringify(entry)}\n`);
  add('verdicts', { event: { type: 'error', text: 'Vorher' } });
  const read = recordingFrom(record);
  const start = { event: { type: 'start', imageUrls: 'ü'.repeat(8_000_000) } };
  for (let bytes = 0; bytes <= constants.MAX_STRING_LENGTH; bytes += 8_000_000) add('verdicts', start);
  add('verdicts', { event: { type: 'error', text: 'Später' } });
  add('verdicts', { event: { type: 'round-refused', variant: 'a', lines: ['eins', 'zwei'] } });
  add('stream', { key: 'a', chunk: '{"type":"result","usage":{"output_tokens":7}}\n' });

  assert.deepEqual(read(), {
    outputTokens: 7,
    errors: ['Später'],
    refusals: [{ variant: 'a', text: 'eins\nzwei' }],
    repairs: [],
  });
});
