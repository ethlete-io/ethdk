import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { markupFindingsOf } from './markup-rules.mjs';
import { quietTurnsOf, repairReplyOf, treeChanged, treeStateOf } from './quiet-turns.mjs';
import { registerStudioIpc } from './studio-ipc.mjs';

const KNOWN = new Set([
  '--et-surface-text',
  '--et-surface-background',
  '--et-tone-fill-rest',
  '--et-tone-on-fill-rest',
  '--et-tone-text-rest',
]);

const hitsOf = (css) =>
  markupFindingsOf({
    page: { sections: [{ id: 's', name: 'Kopf', purpose: 'p', why: 'w', html: '<p class="a">x</p>', css }] },
    parts: { parts: {} },
    knownEtVars: KNOWN,
  }).filter((finding) => finding.rule === 'unknown-et-var');

test('an unknown tone colour names the variable that holds the product primary, never an ink variable', () => {
  for (const name of [
    '--et-tone-primary',
    '--et-tone-background',
    '--et-tone-accent',
    '--et-tone-green',
    '--et-tone-sky-blue',
  ]) {
    const [hit] = hitsOf(`.a { color: var(${name}); }`);
    assert.match(hit.agentText, /--et-tone-fill-rest/u, name);
    assert.match(hit.agentText, /--et-tone-on-fill-rest/u, name);
    assert.doesNotMatch(hit.agentText, /--et-surface-text|--et-tone-text-rest/u, name);
  }
});

test('the six unknown tone variables of the r1 page each get a notice naming a real variable', () => {
  const css =
    '.a{color:var(--et-tone-primary)}.b{background:var(--et-tone-primary)}.c{color:var(--et-tone-primary)}' +
    '.d{color:var(--et-tone-primary)}.e{color:var(--et-tone-primary)}.f{background:var(--et-tone-background)}';
  const hits = hitsOf(css);
  assert.equal(hits.length, 2);
  for (const hit of hits) {
    const named = hit.agentText.match(/--et-[a-z-]+/gu).slice(1);
    assert.ok(named.length > 0 && named.every((name) => KNOWN.has(name)), hit.agentText);
  }
});

test('a variable with no colour meaning keeps the generic notice', () => {
  const [hit] = hitsOf('.a { gap: var(--et-gap-huge); }');
  assert.match(hit.agentText, /nimm eine bekannte --et-\* Variable/u);
});

test('a repair turn shows its reply only when a project file changed', () => {
  const turns = quietTurnsOf();
  turns.sent('repair', () => new Map());
  assert.equal(turns.quiet, true);
  assert.equal(turns.repair, true);
  turns.ended();
  turns.sent(true);
  assert.equal(turns.repair, false);

  const reply = repairReplyOf();
  reply.see({ type: 'text', id: 'm1', text: 'Das Grün steht wieder auf den Punkten.' });
  assert.deepEqual(reply.take(true), { id: 'm1', text: 'Das Grün steht wieder auf den Punkten.' });
  assert.equal(reply.take(false), null);
  assert.equal(repairReplyOf().take(true), null);
});

const FAKE_AGENT = (page, { tool, change, lag, stamp }) => `#!/usr/bin/env node
const { readFileSync, writeFileSync } = require('node:fs');
let turns = 0;
const emit = (value) => process.stdout.write(JSON.stringify(value) + '\\n');
process.stdin.on('data', (chunk) => {
  const text = JSON.parse(chunk.toString().trim()).message.content;
  turns += 1;
  const id = 'msg_' + turns;
  const repair = /zeichnet SDK-Teile von Hand/.test(text);
  if (repair) {
    emit({ type: 'assistant', message: { id: 'tool_' + turns, content: [{ type: 'tool_use', id: 'tu_1', name: ${JSON.stringify(tool)}, input: {} }] } });
    if (${change}) writeFileSync(${JSON.stringify(page)}, readFileSync(${JSON.stringify(page)}, 'utf8') + ' ');
    emit({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu_1', content: 'ok' }] } });
  }
  const reply = repair ? 'Das Markengrün steht wieder auf den Punkten.' : 'Verstanden.';
  emit({ type: 'stream_event', event: { type: 'message_start', message: { id } } });
  emit({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } } });
  emit({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: reply } } });
  emit({ type: 'assistant', message: { id, content: [{ type: 'text', text: reply }] } });
  setTimeout(() => (repair && require('node:fs').writeFileSync(${JSON.stringify(stamp)}, String(Date.now())), emit({ type: 'result', subtype: 'success', is_error: false, result: reply })), repair ? ${lag} : 0);
});
setInterval(() => undefined, 1000);
`;

const REPLY = 'Das Markengrün steht wieder auf den Punkten.';

async function repairRun({ tool, change, lag = 0, settle = 0 }) {
  const root = mkdtempSync(join(tmpdir(), 'studio-v3-repair-'));
  after(() => rmSync(root, { recursive: true, force: true }));
  const design = join(root, '.ethlete', 'design');
  const pageFile = join(design, 'sdk', 'pages', 'start', 'page.json');
  mkdirSync(join(design, 'sdk', 'pages', 'start'), { recursive: true });
  mkdirSync(join(design, 'sdk', 'start'), { recursive: true });
  writeFileSync(join(design, 'sdk', 'product.json'), JSON.stringify({ name: 'sdk' }));
  writeFileSync(join(design, 'config.json'), JSON.stringify({ products: { sdk: { base: '@ethlete/components' } } }));
  writeFileSync(
    pageFile,
    JSON.stringify({
      sections: [
        {
          id: 'kopf',
          name: 'Kopf',
          purpose: 'p',
          why: 'w',
          html: '<header><div class="cta">Los</div></header>',
          css: '',
        },
      ],
      replies: ['Mehr'],
    }),
  );
  const bin = join(root, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'claude'), FAKE_AGENT(pageFile, { tool, change, lag, stamp: join(root, 'turn-end') }));
  chmodSync(join(bin, 'claude'), 0o755);
  const previous = { path: process.env.PATH, project: process.env.STUDIO_V3_PROJECT };
  process.env.PATH = `${bin}:${previous.path}`;
  process.env.STUDIO_V3_PROJECT = root;
  const handlers = new Map();
  const events = [];
  const stop = registerStudioIpc({
    ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
    dialog: {},
    app: { getPath: () => join(root, 'user-data') },
    window: {
      isDestroyed: () => false,
      webContents: { on: () => undefined, send: (_channel, event) => events.push({ ...event, at: Date.now() }) },
    },
  });
  try {
    await handlers.get('product:watch')({}, { key: 'a', productId: 'sdk' });
    await new Promise((resolve) => setTimeout(resolve, 600));
    await handlers.get('chat:answer')({}, { key: 'a', productId: 'sdk', answers: {}, text: 'Hallo' });
    const deadline = Date.now() + (settle || 15_000);
    const replies = () => events.filter((event) => event.type === 'text' && event.text === REPLY);
    while (!replies().length && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const ended = existsSync(join(root, 'turn-end')) ? Number(readFileSync(join(root, 'turn-end'), 'utf8')) : null;
    const texts = [
      ...new Map(events.filter((event) => event.type === 'text').map((event) => [event.id, event.text])).values(),
    ];

    return { texts, replies: replies(), ended };
  } finally {
    stop();
    process.env.PATH = previous.path;
    if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous.project;
  }
}

test('a repair turn that rewrote page.json through Bash shows one chat line, held until the turn ended', async () => {
  const run = await repairRun({ tool: 'Bash', change: true, lag: 600 });
  assert.deepEqual(run.texts, ['Verstanden.', REPLY]);
  assert.equal(run.replies.length, 1);
  assert.ok(run.ended !== null && run.replies[0].at >= run.ended, 'the line came before the turn ended');
});

test('a repair turn that changed no file stays silent, whatever tool it used', async () => {
  const run = await repairRun({ tool: 'Edit', change: false, lag: 0, settle: 3000 });
  assert.deepEqual(run.texts, ['Verstanden.']);
});

const oldTreeStateOf = (dir) => {
  const state = new Map();
  const walk = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) walk(path);
      else {
        const { size, mtimeNs } = statSync(path, { bigint: true });
        state.set(path, `${size}:${mtimeNs}`);
      }
    }
  };
  walk(dir);

  return state;
};

test('a repair queued behind another turn counts only what the repair itself changed, never Studio writes', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v3-repair-base-'));
  after(() => rmSync(root, { recursive: true, force: true }));
  const pages = join(root, 'sdk', 'pages', 'start');
  mkdirSync(pages, { recursive: true });
  writeFileSync(join(pages, 'page.json'), '{}');

  const turns = quietTurnsOf();
  turns.sent(false, () => treeStateOf(root));
  const oldBaseline = oldTreeStateOf(root);
  turns.sent('repair', () => treeStateOf(root));

  writeFileSync(join(pages, 'page.json'), '{ "von": "dem Turn davor" }');
  turns.ended(() => treeStateOf(root));
  writeFileSync(join(pages, 'changes.json'), '{ "asked": [] }');

  assert.equal(turns.repair, true);
  assert.equal(treeChanged(oldBaseline, oldTreeStateOf(root)), true, 'the old logic counted the earlier turn');
  assert.equal(treeChanged(turns.base, treeStateOf(root)), false);
  writeFileSync(join(pages, 'page.json'), '{ "von": "der Reparatur" }');
  assert.equal(treeChanged(turns.base, treeStateOf(root)), true);
});
