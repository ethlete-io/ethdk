import './fixtures/agent-free-path.mjs';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { markupFindingsOf } from './markup-rules.mjs';
import { quietTurnsOf, repairReplyOf } from './quiet-turns.mjs';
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
  for (const name of ['--et-tone-primary', '--et-tone-background', '--et-tone-accent']) {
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

test('a repair turn shows its reply only when it wrote a file', () => {
  const turns = quietTurnsOf();
  turns.sent('repair');
  assert.equal(turns.quiet, true);
  assert.equal(turns.repair, true);
  turns.ended();
  turns.sent(true);
  assert.equal(turns.repair, false);

  const wrote = repairReplyOf();
  wrote.see({ type: 'tool', id: 't1', name: 'Edit' });
  wrote.see({ type: 'tool-result', id: 't1', error: false });
  wrote.see({ type: 'text', id: 'm1', text: 'Das Grün steht wieder auf den Punkten.' });
  assert.deepEqual(wrote.take(), { id: 'm1', text: 'Das Grün steht wieder auf den Punkten.' });

  const readOnly = repairReplyOf();
  readOnly.see({ type: 'tool', id: 't1', name: 'Read' });
  readOnly.see({ type: 'tool-result', id: 't1', error: false });
  readOnly.see({ type: 'text', id: 'm1', text: 'Nichts zu tun.' });
  assert.equal(readOnly.take(), null);

  const failed = repairReplyOf();
  failed.see({ type: 'tool', id: 't1', name: 'Write' });
  failed.see({ type: 'tool-result', id: 't1', error: true });
  failed.see({ type: 'text', id: 'm1', text: 'Fehlgeschlagen.' });
  assert.equal(failed.take(), null);
});

const FAKE_AGENT = (page) => `#!/usr/bin/env node
const { readFileSync, writeFileSync } = require('node:fs');
let turns = 0;
const emit = (value) => process.stdout.write(JSON.stringify(value) + '\\n');
process.stdin.on('data', (chunk) => {
  const text = JSON.parse(chunk.toString().trim()).message.content;
  turns += 1;
  const id = 'msg_' + turns;
  const repair = /zeichnet SDK-Teile von Hand/.test(text);
  if (repair) {
    writeFileSync(${JSON.stringify(page)}, readFileSync(${JSON.stringify(page)}, 'utf8'));
    emit({ type: 'assistant', message: { id: 'tool_' + turns, content: [{ type: 'tool_use', id: 'tu_1', name: 'Edit', input: { file_path: ${JSON.stringify(page)} } }] } });
    emit({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu_1', content: 'ok' }] } });
  }
  const reply = repair ? 'Das Markengrün steht wieder auf den Punkten.' : 'Verstanden.';
  emit({ type: 'stream_event', event: { type: 'message_start', message: { id } } });
  emit({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } } });
  emit({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: reply } } });
  emit({ type: 'assistant', message: { id, content: [{ type: 'text', text: reply }] } });
  emit({ type: 'result', subtype: 'success', is_error: false, result: reply });
});
setInterval(() => undefined, 1000);
`;

test('the silent markup repair turn shows one chat line with its reply once it changed a file', async () => {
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
  writeFileSync(join(bin, 'claude'), FAKE_AGENT(pageFile));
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
      webContents: { on: () => undefined, send: (_channel, event) => events.push(event) },
    },
  });
  try {
    await handlers.get('product:watch')({}, { key: 'a', productId: 'sdk' });
    await new Promise((resolve) => setTimeout(resolve, 600));
    await handlers.get('chat:answer')({}, { key: 'a', productId: 'sdk', answers: {}, text: 'Hallo' });
    const deadline = Date.now() + 15_000;
    const texts = () => [
      ...new Map(events.filter((event) => event.type === 'text').map((event) => [event.id, event.text])).values(),
    ];
    while (!texts().includes('Das Markengrün steht wieder auf den Punkten.') && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.deepEqual(texts(), ['Verstanden.', 'Das Markengrün steht wieder auf den Punkten.']);
  } finally {
    stop();
    process.env.PATH = previous.path;
    if (previous.project === undefined) delete process.env.STUDIO_V3_PROJECT;
    else process.env.STUDIO_V3_PROJECT = previous.project;
  }
});
