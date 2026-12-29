import './agent-free-path.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { agentsEnded } from './agents-ended.mjs';
import { copyOfCase } from './case-dir.mjs';
import { fixtureLooks } from './looks.mjs';
import { completeJsonlLines } from '../jsonl-lines.mjs';
import { registerStudioIpc } from '../studio-ipc.mjs';

export const BRIEF = {
  variants: [
    {
      id: 'kopfleiste',
      name: 'Abendkino',
      direction: 'Für Paare am Abend, ruhig und dunkel; zählt: schnell etwas finden.',
      why: 'Ein ruhiger Abend zu zweit.',
    },
    {
      id: 'pille',
      name: 'Familiensofa',
      recommended: true,
      direction: 'Für Familien am Wochenende, warm und verspielt; zählt: was die Kinder sehen dürfen.',
      why: 'Ein Sofa für die ganze Familie.',
      meets: ['Schnell etwas finden', 7],
    },
    {
      id: 'seitenleiste',
      name: 'Sammlerregal',
      direction: 'Für Filmfans, die stöbern, sachlich wie ein Archiv; zählt: Tiefe statt Neuheit.',
      why: 'Ein Regal zum Stöbern.',
    },
  ].map((variant, at) => ({ ...variant, foundations: fixtureLooks()[at] })),
};

export const freeHtmlOf = (variant, valid) =>
  `<header ${valid ? 'data-section="kopf"' : 'class="kopf"'}><nav class="links"><a href="#">Start</a></nav></header>\n<main ${valid ? 'data-section="regal"' : 'class="regal"'}><h1>${variant}</h1><img src="./assets/images/poster.png" alt=""></main>\n`;
export const freeCssOf = (variant) =>
  `.${variant} { display: grid; }\nmain { background: url('assets/images/poster.png'); }\n`;

const FAKE_CLAUDE = (dir, brief) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const dir = ${JSON.stringify(dir)};
const freeHtmlOf = ${freeHtmlOf.toString()};
const freeCssOf = ${freeCssOf.toString()};
const brief = ${JSON.stringify(JSON.stringify(brief))};
const argv = process.argv.slice(2);
const flag = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
const sessionId = flag('--session-id') ?? flag('--resume');
const role = flag('--tools') === 'Read,Write,Edit,Glob,Grep' ? 'worker' : 'parent';
fs.appendFileSync(path.join(dir, 'launches.jsonl'), JSON.stringify({ sessionId, role, tools: flag('--tools'), fresh: argv.includes('--session-id'), cwd: process.cwd(), addDir: flag('--add-dir') }) + '\\n');
process.on('SIGTERM', () => setTimeout(() => process.exit(0), 3000));
let variant = null;
let n = 0;
let buffer = '';
let queue = Promise.resolve();
const gate = (name) => new Promise((resolve) => {
  const check = () => (fs.existsSync(path.join(dir, 'gates', name)) ? resolve() : setTimeout(check, 20));
  check();
});
const reply = (text) => {
  const id = 'msg-' + sessionId + '-' + n;
  process.stdout.write(JSON.stringify({ type: 'assistant', message: { id, content: [{ type: 'text', text }] } }) + '\\n');
  process.stdout.write(JSON.stringify({ type: 'result', is_error: false, duration_ms: 1, result: text }) + '\\n');
};
let files = null;
const emit = (entry) => process.stdout.write(JSON.stringify(entry) + '\\n');
const streamSteps = async () => {
  const id = 'msg-' + sessionId + '-steps';
  emit({ type: 'stream_event', event: { type: 'message_start', message: { id } } });
  emit({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } } });
  emit({ type: 'system', subtype: 'thinking_tokens', estimated_tokens: 400, estimated_tokens_delta: 400 });
  await gate(variant + '-thought');
  emit({ type: 'stream_event', event: { type: 'content_block_stop', index: 0 } });
  const html = path.join(process.cwd(), files.html);
  emit({ type: 'assistant', message: { id, content: [{ type: 'tool_use', id: 'tool-' + sessionId, name: 'Write', input: { file_path: html } }] } });
  emit({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tool-' + sessionId }] } });
};
const growingOf = () => {
  const file = path.join(dir, 'growing.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8'))[variant] : null;
};
const streamTemplate = async (pieces, file = files.html, name = variant) => {
  const event = (one) => emit({ type: 'stream_event', event: one });
  const json = (partial_json) => event({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json } });
  event({ type: 'message_start', message: { id: 'msg-' + sessionId + '-grow' } });
  event({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'grow-' + sessionId, name: 'Write' } });
  json('{"file_path": ' + JSON.stringify(path.join(process.cwd(), file)) + ', "content": "');
  for (const [index, piece] of pieces.entries()) {
    await gate(name + '-piece-' + (index + 1));
    if (piece === null) process.exit(1);
    if (piece.error) return piece.error;
    json(piece);
  }
};
const variantReply = () => {
  const bad = JSON.parse(fs.readFileSync(path.join(dir, 'bad.json'), 'utf8'))[variant] ?? 0;
  const drafts = fs.existsSync(path.join(dir, 'drafts.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'drafts.json'), 'utf8'))[variant] : null;
  fs.writeFileSync(path.join(process.cwd(), files.html), drafts ? (drafts[n - 1] ?? drafts.at(-1)) : freeHtmlOf(variant, n > bad));
  fs.writeFileSync(path.join(process.cwd(), files.css), freeCssOf(variant));
  const classes = fs.existsSync(path.join(dir, 'classes.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'classes.json'), 'utf8'))[variant] : null;
  if (classes) fs.writeFileSync(path.join(process.cwd(), files.html.replace(/\\.html$/u, '.component.ts')), classes[n - 1] ?? classes.at(-1));
  const drawings = path.join(dir, 'drawings.json');
  if (fs.existsSync(drawings)) fs.writeFileSync(path.join(process.cwd(), files.html.replace(/\\.html$/u, '.drawings.html')), JSON.parse(fs.readFileSync(drawings, 'utf8')));
  const data = fs.existsSync(path.join(dir, 'data.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'))[variant] : null;
  if (data && files.data) {
    fs.mkdirSync(path.dirname(path.join(process.cwd(), files.data)), { recursive: true });
    fs.writeFileSync(path.join(process.cwd(), files.data), JSON.stringify(data[n - 1] ?? data.at(-1)));
  }
  return 'Die Seite steht.';
};
const answer = async (text) => {
  n++;
  if (role === 'worker' && !variant) {
    variant = /id \`([a-z0-9-]+)\`/.exec(text)[1];
    files = { html: /\`([^\`]+\\.html)\`/.exec(text)[1], css: /\`([^\`]+\\.css)\`/.exec(text)[1], data: /\`([^\`]+\\/data\\/[^\`]+\\.json)\`/.exec(text)?.[1] };
  }
  fs.appendFileSync(path.join(dir, 'turns.jsonl'), JSON.stringify({ sessionId, role, variant, n, text }) + '\\n');
  const rewrites = path.join(dir, 'rewrites.json');
  if (role === 'parent' && n > 1 && fs.existsSync(rewrites)) {
    const { file, pieces } = JSON.parse(fs.readFileSync(rewrites, 'utf8'));
    await streamTemplate(pieces, file, 'parent');
    await gate('parent-written');
  }
  if (role === 'parent' && n > 1 && !text.includes('answer with only this JSON')) return reply('Gut, die Startseite steht.');
  await gate(role === 'parent' ? 'parent-' + n : variant + '-' + n);
  if (role === 'worker' && n === 1 && fs.existsSync(path.join(dir, 'steps'))) await streamSteps();
  const asks = path.join(dir, 'asks.json');
  if (role === 'parent' && n === 1 && fs.existsSync(asks)) {
    const file = path.join(process.cwd(), 'start/questions.json');
    emit({ type: 'assistant', message: { id: 'msg-asks', content: [{ type: 'tool_use', id: 'asks', name: 'Write', input: { file_path: file } }] } });
    fs.copyFileSync(asks, file);
    emit({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'asks' }] } });
  }
  if (role === 'worker' && growingOf()) {
    fs.writeFileSync(path.join(process.cwd(), files.css), freeCssOf(variant));
    emit({ type: 'assistant', message: { id: 'msg-' + sessionId + '-css', content: [{ type: 'tool_use', id: 'css-' + sessionId, name: 'Write', input: { file_path: path.join(process.cwd(), files.css) } }] } });
    const error = await streamTemplate(growingOf());
    if (error) return emit({ type: 'result', subtype: 'success', is_error: true, result: error });
    await gate(variant + '-written');
  }
  reply(role === 'parent' ? brief : variantReply());
};
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  buffer += chunk;
  const lines = buffer.split('\\n');
  buffer = lines.pop();
  for (const line of lines.filter(Boolean)) {
    const text = JSON.parse(line).message.content;
    queue = queue.then(() => answer(text));
  }
});
setInterval(() => undefined, 1000);
`;

const WAIT_LIMIT_MS = 120_000;
export const TEST_LIMIT_MS = 180_000;

export const until = async (check, what) => {
  const end = performance.now() + WAIT_LIMIT_MS;
  while (performance.now() < end) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail(`timed out: ${what}`);
};

const copyOfFixture = async (fixture) => {
  const project = await mkdtemp(join(tmpdir(), 'studio-v3-fan-out-project-'));
  await cp(fixture, project, { recursive: true });

  return project;
};

const FAKE_CODEX = (dir, html) => `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const dir = ${JSON.stringify(dir)};
const brief = ${JSON.stringify(JSON.stringify(BRIEF))};
const line = (event) => process.stdout.write(JSON.stringify(event) + '\\n');
if (process.argv.includes('login') || process.argv.includes('--version')) process.exit(0);
fs.appendFileSync(path.join(dir, 'launches.jsonl'), JSON.stringify({ role: 'codex' }) + '\\n');
const say = (text) => {
  line({ type: 'item.completed', item: { id: 'i0', type: 'agent_message', text } });
  line({ type: 'turn.completed' });
};
let prompt = '';
process.stdin.on('data', (chunk) => (prompt += chunk)).on('end', () => {
  line({ type: 'thread.started', thread_id: 'thread-1' });
  if (prompt.includes('answer with only this JSON')) return say(brief);
  const round = path.join(process.cwd(), 'pages/start/layouts-round-1');
  fs.mkdirSync(round, { recursive: true });
  fs.writeFileSync(path.join(round, 'eigen.html'), ${JSON.stringify(html.slice(0, html.length / 2))});
  const end = setInterval(() => {
    if (!fs.existsSync(path.join(dir, 'gates', 'codex-end'))) return;
    clearInterval(end);
    say('Gut.');
  }, 20);
});
`;

export const studioWith = async ({
  brief = BRIEF,
  bad = {},
  dialog = {},
  renderCheck = null,
  window: hidden = {},
  openRender = null,
  spawnAgent = null,
  fixture = null,
  steps = false,
  growing = null,
  codexWrites = null,
  workerTimeoutMs,
  recordRoot = '',
  prepare = () => undefined,
  notify = undefined,
} = {}) => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-v3-fan-out-'));
  const project = fixture
    ? await copyOfFixture(fixture)
    : copyOfCase('STUDIO_V3_FAN_OUT_CASE', 'studio-v3-fan-out-project-');
  const folder = join(project, '.ethlete', 'design', 'tomflix');
  if (!fixture) {
    await rm(join(folder, 'pages', 'start'), { recursive: true, force: true });
    await rm(join(folder, 'start', 'direction.json'));
    await rm(join(folder, 'start', 'adopted.json'));
    await rm(join(folder, 'foundations'), { recursive: true });
    await rm(join(folder, 'start', 'agent-sessions.json'), { force: true });
  }
  await prepare(folder);
  const bin = join(dir, 'bin');
  await mkdir(bin);
  await mkdir(join(dir, 'gates'));
  await writeFile(join(dir, 'bad.json'), JSON.stringify(bad));
  if (growing) await writeFile(join(dir, 'growing.json'), JSON.stringify(growing));
  if (steps) await writeFile(join(dir, 'steps'), '');
  await writeFile(join(bin, 'claude'), FAKE_CLAUDE(dir, brief), { mode: 0o755 });
  if (codexWrites) await writeFile(join(bin, 'codex'), FAKE_CODEX(dir, codexWrites), { mode: 0o755 });
  await writeFile(join(dir, 'studio-v3-agent.json'), JSON.stringify({ cli: codexWrites ? 'codex' : 'claude' }));
  const previous = { ...process.env };
  Object.assign(process.env, {
    PATH: [bin, process.env.PATH].join(delimiter),
    STUDIO_V3_PROJECT: project,
    STUDIO_V3_RECORD: recordRoot,
    STUDIO_V3_AGENT_LOG: '',
    CLAUDE_CONFIG_DIR: join(dir, 'claude-config'),
    CODEX_HOME: join(dir, 'codex-config'),
  });
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog,
    notify,
    app: { getPath: () => dir },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_name, event) => events.push(event) },
    },
    ...hidden,
    layoutFanOut: {
      ...(growing ? { draftEveryMs: 0 } : {}),
      ...(renderCheck ? { renderCheck } : {}),
      ...(openRender ? { openRender } : {}),
      ...(spawnAgent ? { spawnAgent } : {}),
      ...(workerTimeoutMs ? { workerTimeoutMs } : {}),
    },
  });
  const jsonl = (name) => readFile(join(dir, name), 'utf8').then(completeJsonlLines, () => []);
  const call = (name, request) => handlers.get(name)({}, request);
  const roundDir = join(folder, 'pages', 'start', 'layouts-round-1');

  return {
    dir,
    folder,
    events,
    call,
    roundDir,
    request: { key: 'tomflix', productId: 'tomflix' },
    launches: () => jsonl('launches.jsonl'),
    turns: () => jsonl('turns.jsonl'),
    open: (name) => writeFile(join(dir, 'gates', name), ''),
    published: (id) => existsSync(join(roundDir, `${id}.json`)),
    close: async () => {
      await stop();
      await agentsEnded();
      process.env = previous;
      await rm(dir, { recursive: true, force: true });
      await rm(project, { recursive: true, force: true });
    },
  };
};

export const logoPickOf = (id) => ({ step: 'logo', round: 1, id, text: `Logo „${id}“ übernommen.` });
export const LOGO_PICK = logoPickOf('a');
export const roundFilesOf = (ids) =>
  ids.flatMap((id) => [`${id}.component.ts`, `${id}.css`, `${id}.html`, `${id}.json`]).sort();
export const workersOf = (launches) => launches.filter(({ role }) => role === 'worker');
export const busyEnds = (events) => events.filter((event) => event.type === 'busy' && !event.busy).length;
export const announcements = (events) =>
  events.filter((event) => event.type === 'text' && /^(?:Drei|Zwei) Seiten zur Auswahl/u.test(event.text));
export const statuses = (events) => [
  ...new Set(events.filter((event) => event.type === 'status').map(({ text }) => text.replace(/ · \d+ s$/u, ''))),
];
export const roundRows = (events) =>
  events.filter((event) => event.type === 'status' && event.round).map(({ round }) => round.variants);
export const rowIs = (row, { name, why }, state) => row.name === name && row.why === why && row.state === state;
export const lastStart = (events) => events.findLast((event) => event.type === 'start');
export const roundOneOf = (start) => start?.layoutRounds?.find(({ number }) => number === 1) ?? null;
export const drawnOf = (start) => (roundOneOf(start)?.variants ?? []).filter(({ drawing }) => !drawing);
export const emptyVariantsOf = (events) =>
  events
    .filter(({ type }) => type === 'start')
    .flatMap((start) => roundOneOf(start)?.variants ?? [])
    .filter(({ drawing, page }) => !drawing && !page);
export const shownOf = (start) =>
  (roundOneOf(start)?.variants ?? []).map(({ id, name, drawing, page }) => [
    id,
    name,
    drawing ? 'placeholder' : !!page,
  ]);
