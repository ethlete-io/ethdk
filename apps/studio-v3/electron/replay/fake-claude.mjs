import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { createInterface } from 'node:readline';

const { STUDIO_REPLAY_DIR: state, STUDIO_REPLAY_FIXTURE: fixture, STUDIO_REPLAY_PROJECT: project } = process.env;
const root = join(project, '.ethlete', 'design');
const turns = readFileSync(join(fixture, 'turns.jsonl'), 'utf8').trimEnd().split('\n').map(JSON.parse);
const cursorPath = join(state, 'cursor');
const sentPath = join(state, 'sent.jsonl');
const moveRoots = (text) => text.replaceAll('<DESIGN_ROOT>', root).replaceAll('<PROJECT_ROOT>', project);
const record = (entry) => appendFileSync(sentPath, `${JSON.stringify(entry)}\n`);

function apply({ op, path, content, old, new: replacement, all }) {
  const file = join(root, path);
  if (!relative(root, file) || relative(root, file).startsWith('../')) throw new Error(`Invalid replay path: ${path}`);
  if (op === 'write') {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, moveRoots(content));
    return true;
  }
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
  const needle = moveRoots(old);
  if (!text.includes(needle)) return false;
  const replace = all ? text.replaceAll.bind(text) : text.replace.bind(text);
  writeFileSync(
    file,
    replace(needle, () => moveRoots(replacement)),
  );
  return true;
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const text = JSON.parse(line).message.content;
  const cursor = Number(readFileSync(cursorPath, 'utf8'));
  const turn = turns[cursor];
  const repair = text.trimEnd().endsWith('Antworte nicht darauf.');
  const consumed = Boolean(turn && repair === turn.silent);
  record({ type: 'sent', text, repair, consumed, turn: turn?.n ?? cursor + 1 });
  if (!consumed) {
    process.stdout.write('{"type":"result","is_error":false,"result":""}\n');
    continue;
  }

  for (const op of turn.ops) {
    if (!apply(op)) record({ type: 'base-differs', turn: turn.n, path: op.path });
  }
  for (const entry of turn.stream.filter((entry) => entry.type === 'user')) {
    for (const result of entry.message.content.filter((result) => result.is_error)) {
      record({ type: 'tool-refusal', turn: turn.n, text: result.content });
    }
  }
  writeFileSync(cursorPath, String(cursor + 1));
  process.stdout.write(`${turn.stream.map((entry) => moveRoots(JSON.stringify(entry))).join('\n')}\n`);
}
