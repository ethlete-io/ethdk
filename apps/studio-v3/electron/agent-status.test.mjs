import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { agentStatusOf, thinkingStatusOf, turnClockOf } from './agent-status.mjs';
import { codexParserOf } from './codex-json.mjs';
import { chatParserOf } from './stream-json.mjs';

const lines = readFileSync(new URL('./fixtures/agent-steps.jsonl', import.meta.url), 'utf8')
  .split('\n')
  .filter(Boolean);
const productFolder = JSON.parse(lines[0]).cwd;

test('a real run names its tools and replies, turn by turn', () => {
  const parse = chatParserOf();
  const turns = [[]];
  for (const event of lines.flatMap(parse)) {
    if (event.type === 'turn-end') {
      turns.push([]);
      continue;
    }
    const status = agentStatusOf(event, productFolder);
    const turn = turns.at(-1);
    if (status && turn.at(-1) !== status) turn.push(status);
  }

  assert.deepEqual(turns, [
    [
      'Liest die gewählte Richtung',
      'Liest das Briefing',
      'Sieht sich die Dateien an',
      'Schreibt Farbvorschläge',
      'Schreibt die Antwort',
    ],
    ['Liest die Farben', 'Schreibt Schriftvorschläge', 'Schreibt die Antwort'],
    ['Liest die Schrift', 'Schreibt Abstandsvorschläge', 'Schreibt die Antwort'],
    ['Schreibt die Antwort'],
    [],
  ]);
});

test('a captured Claude thinking block raises its label from token estimates and leaves its duration', (t) => {
  const progress = [
    '{"type":"stream_event","event":{"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}}',
    '{"type":"system","subtype":"thinking_tokens","estimated_tokens":50,"estimated_tokens_delta":50}',
    '{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":""}}}',
    '{"type":"system","subtype":"thinking_tokens","estimated_tokens":250,"estimated_tokens_delta":100}',
    '{"type":"system","subtype":"thinking_tokens","estimated_tokens":650,"estimated_tokens_delta":100}',
  ];
  const stop = '{"type":"stream_event","event":{"type":"content_block_stop","index":0}}';
  const parse = chatParserOf();
  const finished = [];
  let status;
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 });
  const thinking = thinkingStatusOf({
    now: Date.now,
    onStatus: (label) => (status = label),
    onFinished: (label) => finished.push(label),
  });
  const feed = (lines) => lines.flatMap(parse).forEach(thinking.handle);

  feed(progress.slice(0, 3));
  assert.equal(status, 'Überlegt');
  feed(progress.slice(3, 4));
  assert.equal(status, 'Überlegt weiter');
  feed(progress.slice(4));
  assert.equal(status, 'Überlegt gründlich');
  t.mock.timers.tick(12_000);
  feed([stop]);
  assert.deepEqual(finished, ['Überlegt · 12 s']);
  assert.equal(status, 'Arbeitet …');
});

test('Codex reasoning progresses during stream silence and only emits its label and duration', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 });
  const parse = codexParserOf({ now: Date.now });
  const finished = [];
  let status;
  const thinking = thinkingStatusOf({
    now: Date.now,
    onStatus: (label) => (status = label),
    onFinished: (label) => finished.push(label),
  });
  const feed = (line) => parse(line).forEach(thinking.handle);
  feed('{"type":"turn.started"}');
  feed('{"type":"item.started","item":{"type":"reasoning","id":"item_0","text":""}}');
  assert.equal(status, 'Überlegt');
  t.mock.timers.tick(5_000);
  assert.equal(status, 'Überlegt weiter');
  feed('{"type":"item.updated","item":{"type":"reasoning","id":"item_0","text":"Private summary"}}');
  t.mock.timers.tick(10_000);
  assert.equal(status, 'Überlegt gründlich');
  const end = parse('{"type":"item.completed","item":{"type":"reasoning","id":"item_0","text":"Private summary"}}');
  assert.deepEqual(end, [{ type: 'thinking-end' }]);
  end.forEach(thinking.handle);
  assert.deepEqual(finished, ['Überlegt · 15 s']);
  t.mock.timers.tick(20_000);
  assert.equal(status, 'Arbeitet …');

  feed('{"type":"turn.started"}');
  t.mock.timers.tick(7_000);
  feed('{"type":"item.completed","item":{"type":"reasoning","id":"item_0","text":"Private summary"}}');
  assert.deepEqual(finished, ['Überlegt · 15 s', 'Überlegt · ca. 7 s']);
});

test('a Claude token update can start thinking without a block and turn end cancels its next update', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 });
  const finished = [];
  const statuses = [];
  const thinking = thinkingStatusOf({
    now: Date.now,
    onStatus: (label) => statuses.push(label),
    onFinished: (label) => finished.push(label),
  });
  const parse = chatParserOf();
  parse('{"type":"system","subtype":"thinking_tokens","estimated_tokens":50,"estimated_tokens_delta":50}').forEach(
    thinking.handle,
  );
  parse('{"type":"result","is_error":false,"duration_ms":61400}').forEach(thinking.handle);
  t.mock.timers.tick(20_000);
  thinking.handle({ type: 'thinking' });
  t.mock.timers.tick(1000);
  thinking.handle({ type: 'exit' });
  assert.deepEqual(statuses, ['Überlegt', 'Überlegt']);
  assert.deepEqual(finished, ['Bearbeitet · 61 s', 'Überlegt · 1 s']);
});

test('a file step shows while its content still streams, once per tool call', () => {
  const parse = chatParserOf();
  const writes = lines.flatMap((line) =>
    parse(line)
      .filter((event) => event.type === 'tool' && event.name === 'Write')
      .map((event) => ({ file: event.path.split('/').at(-1), from: JSON.parse(line).type })),
  );

  assert.deepEqual(writes, [
    { file: 'colors-round-1.json', from: 'stream_event' },
    { file: 'typography-round-1.json', from: 'stream_event' },
    { file: 'spacing-round-1.json', from: 'stream_event' },
  ]);
});

test('before the product exists, paths below the design root carry the product folder', () => {
  const root = '/p/.ethlete/design';

  assert.equal(
    agentStatusOf({ type: 'tool', name: 'Write', path: `${root}/minzwerk/product.json` }, root),
    'Legt das Produkt an',
  );
  assert.equal(
    agentStatusOf({ type: 'tool', name: 'Write', path: `${root}/minzwerk/start/questions.json` }, root),
    'Schreibt die Fragen',
  );
});

test('every step file has its own status', () => {
  const folder = '/p/.ethlete/design/minzwerk';
  const statusOf = (name, path) => agentStatusOf({ type: 'tool', name, path: `${folder}/${path}` }, folder);

  assert.equal(statusOf('Write', 'start/round-2.json'), 'Schreibt Richtungsvorschläge');
  assert.equal(statusOf('Write', 'start/icons-round-1.json'), 'Schreibt Iconvorschläge');
  assert.equal(statusOf('Write', 'start/logo-round-1-a.svg'), 'Zeichnet Logovorschläge');
  assert.equal(statusOf('Edit', 'start/colors-round-3.json'), 'Schreibt Farbvorschläge');
  assert.equal(statusOf('Read', 'foundations/spacing/spacing.json'), 'Liest die Abstände');
  assert.equal(statusOf('Read', 'start/answers.json'), 'Liest die Antworten');
  assert.equal(statusOf('Read', 'notes.md'), 'Liest notes.md');
});

test('files outside the folder and unknown tools fall back to a general status', () => {
  const folder = '/p/.ethlete/design/minzwerk';

  assert.equal(agentStatusOf({ type: 'tool', name: 'Read', path: '/etc/hosts' }, folder), 'Liest eine Datei');
  assert.equal(agentStatusOf({ type: 'tool', name: 'Write', path: null }, folder), 'Schreibt eine Datei');
  assert.equal(agentStatusOf({ type: 'tool', name: 'WebFetch', path: null }, folder), 'Arbeitet …');
  assert.equal(agentStatusOf({ type: 'turn-end', error: null }, folder), null);
});

test('the turn clock adds seconds to a working label once a second, never to thinking, and stops at the end', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 0 });
  const shown = [];
  const clock = turnClockOf({ emit: (text) => shown.push(text), now: Date.now });
  clock.begin();
  clock.set('Arbeitet …');
  t.mock.timers.tick(1000);
  t.mock.timers.tick(1000);
  t.mock.timers.tick(500);
  clock.set('Überlegt');
  clock.set('Schreibt die Antwort');
  clock.end();
  t.mock.timers.tick(5000);

  assert.deepEqual(shown, [
    'Arbeitet …',
    'Arbeitet … · 1 s',
    'Arbeitet … · 2 s',
    'Überlegt',
    'Schreibt die Antwort · 2 s',
  ]);
});
