import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

const [source, annotations, destination] = process.argv.slice(2);
assert.ok(
  source && annotations && destination,
  'Usage: node convert.mjs <stream.jsonl> <annotations-dir> <output-dir>',
);

const readJson = async (name) => JSON.parse(await readFile(join(annotations, name), 'utf8'));
const [meta, actions, expected] = await Promise.all(['meta.json', 'actions.json', 'expected.json'].map(readJson));
const entries = (await readFile(source, 'utf8'))
  .trimEnd()
  .split('\n')
  .map((line) => JSON.parse(line));
const init = entries.find((entry) => entry.type === 'system' && entry.subtype === 'init');
const root = init.cwd;
const project = resolve(root, '../..');
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

function writeOpsOf(path, content) {
  const layout = /(?:^|\/)pages\/[^/]+\/layouts-round-[1-9]\d*\.json$/u;
  if (!layout.test(path)) return [{ op: 'write', path, content }];
  const { note, replies, variants } = JSON.parse(content);
  const ids = variants.map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length, `Duplicate layout variant in ${path}`);

  return variants.map(({ id, ...variant }) => {
    assert.match(id, /^[a-z0-9][a-z0-9-]*$/u, `Invalid layout variant id in ${path}`);
    return {
      op: 'write',
      path: `${path.slice(0, -'.json'.length)}/${id}.json`,
      content: `${JSON.stringify({ note, replies, ...variant }, null, 2)}\n`,
    };
  });
}

function streamEntryOf(entry) {
  switch (entry.type) {
    case 'system': {
      const { type, subtype, cwd, model, session_id, estimated_tokens } = entry;
      if (subtype === 'init') return { type, subtype, cwd, model, session_id };
      return subtype === 'thinking_tokens' ? { type, subtype, estimated_tokens } : null;
    }
    case 'stream_event': {
      const { event } = entry;
      if (event.type === 'message_start')
        return { type: entry.type, event: { type: event.type, message: { id: event.message.id } } };
      if (event.type === 'content_block_stop') return { type: entry.type, event };
      if (event.type !== 'content_block_start') return null;
      const { type, id, name } = event.content_block;
      return { type: entry.type, event: { type: event.type, index: event.index, content_block: { type, id, name } } };
    }
    case 'assistant': {
      const { id, content } = entry.message;
      return {
        type: entry.type,
        error: entry.error,
        message: {
          id,
          content: content.flatMap((block) => {
            if (block.type === 'text') return [block];
            if (block.type !== 'tool_use') return [];
            const { type, id, name, input } = block;
            return [{ type, id, name, input: { file_path: input?.file_path } }];
          }),
        },
      };
    }
    case 'user':
      return {
        type: entry.type,
        message: {
          content: entry.message.content
            .filter((block) => block.type === 'tool_result')
            .map((block) => ({
              type: block.type,
              tool_use_id: block.tool_use_id,
              is_error: block.is_error,
              content: block.is_error ? block.content : undefined,
            })),
        },
      };
    case 'result':
      return entry;
    default:
      return null;
  }
}

const turns = [];
let turn;
let pending;
for (const entry of entries) {
  if (!turn) {
    const n = turns.length + 1;
    turn = { n, at: entry.written_at, durationMs: null, silent: expected[n]?.silent ?? false, ops: [], stream: [] };
    pending = new Map();
  }
  if (entry.type === 'assistant') {
    for (const block of entry.message.content.filter((block) => block.type === 'tool_use')) {
      if (['Write', 'Edit'].includes(block.name)) pending.set(block.id, block);
    }
  }
  if (entry.type === 'user') {
    for (const result of entry.message.content) {
      const block = pending.get(result.tool_use_id);
      if (!block || result.is_error) continue;
      pending.delete(result.tool_use_id);
      const input = block.input;
      const path = relative(root, input.file_path);
      assert.ok(path && !path.startsWith('../'), `Operation outside the design root: ${input.file_path}`);
      if (block.name === 'Write') turn.ops.push(...writeOpsOf(path, input.content));
      else
        turn.ops.push({
          op: 'edit',
          path,
          old: input.old_string,
          new: input.new_string,
          all: input.replace_all ?? false,
          originalSha: sha256(entry.tool_use_result.originalFile),
        });
    }
  }
  const streamEntry = streamEntryOf(entry);
  if (streamEntry) turn.stream.push(streamEntry);
  if (entry.type === 'result') {
    turn.durationMs = entry.duration_ms;
    turns.push(turn);
    turn = null;
  }
}
assert.ok(!turn, 'The recording ends before its last result');

const sanitize = (text) => text.replaceAll(root, '<DESIGN_ROOT>').replaceAll(project, '<PROJECT_ROOT>');
const writeJson = (name, value) => writeFile(join(destination, name), sanitize(`${JSON.stringify(value, null, 2)}\n`));
await mkdir(destination, { recursive: true });
await Promise.all([
  writeJson('meta.json', { ...meta, model: init.model, date: init.written_at.slice(0, 10) }),
  writeJson('actions.json', actions),
  writeJson('expected.json', expected),
  writeFile(join(destination, 'turns.jsonl'), sanitize(`${turns.map((turn) => JSON.stringify(turn)).join('\n')}\n`)),
]);
