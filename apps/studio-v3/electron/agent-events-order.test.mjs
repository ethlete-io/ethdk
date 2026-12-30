import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { agentOf } from './agent-process.mjs';

const streamed = (event) => ({ type: 'stream_event', event });
const WRITE = { type: 'tool_use', id: '2', name: 'Write' };
const LINES = [
  {
    type: 'assistant',
    message: { id: 'm', content: [{ type: 'tool_use', id: '1', name: 'Write', input: { file_path: '/a.json' } }] },
  },
  { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: '1', content: 'ok' }] } },
  streamed({ type: 'content_block_start', index: 0, content_block: WRITE }),
  streamed({
    type: 'content_block_delta',
    index: 0,
    delta: { type: 'input_json_delta', partial_json: '{"file_path":"/a.html","content":"<p>' },
  }),
  { type: 'result', is_error: false, result: '' },
];

test('a piece of a file comes after what the agent did before it, also when both arrive at once', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-events-order-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = LINES.map((line) => `${JSON.stringify(line)}\n`).join('');
  const source = `process.stdout.write(${JSON.stringify(output)}); setInterval(() => undefined, 1000);`;
  await writeFile(join(dir, 'claude'), `#!${process.execPath}\n${source}`, { mode: 0o755 });
  const path = process.env.PATH;
  t.after(() => (process.env.PATH = path));
  process.env.PATH = [dir, path].join(delimiter);
  const seen = [];
  await new Promise((resolve, reject) => {
    const agent = agentOf({
      cwd: dir,
      settings: { cli: 'claude' },
      sessionId: 's',
      resume: false,
      instructions: 'x',
      onWriting: () => void seen.push('piece'),
      onEvent: ({ type, path: file, error }) => {
        if (type === 'exit') reject(new Error(error));
        if (type === 'turn-end') resolve();
        else if (type.startsWith('tool')) seen.push(file ?? type);
      },
    });
    t.after(() => agent.stop());
  });
  assert.deepEqual(seen, ['/a.json', 'tool-result', 'piece', '/a.html']);
});
