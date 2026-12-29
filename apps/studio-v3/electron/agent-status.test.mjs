import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
      'Liest eine Datei',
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

test('a captured Claude thinking block counts up seconds and tokens live and leaves its duration', (t) => {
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
  const shown = [];
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 });
  const clock = turnClockOf({ emit: (text) => shown.push(text), now: Date.now });
  const thinking = thinkingStatusOf({
    now: Date.now,
    onStatus: (label) => clock.set(label),
    onFinished: (label) => finished.push(label),
  });
  const feed = (lines) =>
    lines.flatMap(parse).forEach((event) => {
      thinking.handle(event);
      if (event.type === 'tokens') clock.tokens(event.total);
    });

  clock.begin();
  feed(progress.slice(0, 3));
  t.mock.timers.tick(300);
  assert.equal(shown.at(-1), 'Überlegt · 0 s · ↓ 50 Tokens');
  t.mock.timers.tick(700);
  feed(progress.slice(3, 4));
  t.mock.timers.tick(300);
  assert.equal(shown.at(-1), 'Überlegt · 1 s · ↓ 250 Tokens');
  t.mock.timers.tick(700);
  feed(progress.slice(4));
  t.mock.timers.tick(300);
  assert.equal(shown.at(-1), 'Überlegt · 2 s · ↓ 650 Tokens');
  t.mock.timers.tick(9_700);
  feed([stop]);
  assert.deepEqual(finished, ['Überlegt · 12 s · ↓ 650 Tokens']);
  assert.equal(shown.at(-1), 'Arbeitet … · 0 s');
  clock.end();
});

test('Codex reasoning emits its label and duration, seconds only', (t) => {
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
  feed('{"type":"item.updated","item":{"type":"reasoning","id":"item_0","text":"Private summary"}}');
  t.mock.timers.tick(10_000);
  const end = parse('{"type":"item.completed","item":{"type":"reasoning","id":"item_0","text":"Private summary"}}');
  assert.deepEqual(end, [{ type: 'thinking-end' }]);
  end.forEach(thinking.handle);
  assert.deepEqual(finished, ['Überlegt · 15 s']);
  assert.equal(status, 'Arbeitet …');

  feed('{"type":"turn.started"}');
  t.mock.timers.tick(7_000);
  feed('{"type":"item.completed","item":{"type":"reasoning","id":"item_0","text":"Private summary"}}');
  assert.deepEqual(finished, ['Überlegt · 15 s', 'Überlegt · ca. 7 s']);
});

test('a Claude token update can start thinking without a block and the turn end keeps its total', (t) => {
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
  assert.deepEqual(finished, ['Bearbeitet · 61 s · ↓ 50 Tokens', 'Überlegt · 1 s']);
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

  assert.equal(statusOf('Write', 'start/icons-round-1.json'), 'Schreibt Iconvorschläge');
  assert.equal(statusOf('Write', 'start/logo-round-1-a.svg'), 'Zeichnet Logovorschläge');
  assert.equal(statusOf('Edit', 'start/colors-round-3.json'), 'Schreibt Farbvorschläge');
  assert.equal(statusOf('Read', 'foundations/spacing/spacing.json'), 'Liest die Abstände');
  assert.equal(statusOf('Read', 'start/answers.json'), 'Liest die Antworten');
  assert.equal(statusOf('Read', 'notes.md'), 'Liest eine Datei');
  assert.equal(statusOf('Write', 'pages/werkstatt/layouts-round-1/an-der-bank.css'), 'Zeichnet eine Variante');
  assert.equal(statusOf('Write', 'pages/werkstatt/new-sections-round-1/a.html'), 'Zeichnet einen Vorschlag');
  assert.equal(statusOf('Write', 'components/karte/karte-round-1/schmal.html'), 'Zeichnet eine Alternative');
});

test('files outside the folder and unknown tools fall back to a general status', () => {
  const folder = '/p/.ethlete/design/minzwerk';

  assert.equal(agentStatusOf({ type: 'tool', name: 'Read', path: '/etc/hosts' }, folder), 'Liest eine Datei');
  assert.equal(agentStatusOf({ type: 'tool', name: 'Write', path: null }, folder), 'Schreibt eine Datei');
  assert.equal(agentStatusOf({ type: 'tool', name: 'Unbekannt', path: null }, folder), 'Arbeitet …');
  assert.equal(agentStatusOf({ type: 'turn-end', error: null }, folder), null);
});

test('every step counts its own seconds and tokens, thinking and tool steps alike', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 });
  const shown = [];
  const clock = turnClockOf({ emit: (text) => shown.push(text), now: Date.now });
  clock.begin();
  clock.set('Arbeitet …');
  t.mock.timers.tick(1000);
  t.mock.timers.tick(1000);
  clock.set('Überlegt');
  clock.tokens(1400);
  t.mock.timers.tick(300);
  t.mock.timers.tick(700);
  clock.tokens(2900);
  t.mock.timers.tick(300);
  t.mock.timers.tick(700);
  clock.set('Schreibt product.json');
  t.mock.timers.tick(1000);
  clock.set('Überlegt');
  clock.end();
  t.mock.timers.tick(5000);

  assert.deepEqual(shown, [
    'Arbeitet … · 0 s',
    'Arbeitet … · 1 s',
    'Arbeitet … · 2 s',
    'Überlegt · 0 s',
    'Überlegt · 0 s · ↓ 1,4k Tokens',
    'Überlegt · 1 s · ↓ 1,4k Tokens',
    'Überlegt · 1 s · ↓ 2,9k Tokens',
    'Überlegt · 2 s · ↓ 2,9k Tokens',
    'Schreibt product.json · 0 s',
    'Schreibt product.json · 1 s',
    'Überlegt · 0 s',
  ]);
});

test('the closing line of a turn leaves out the time and tokens its thinking lines show', () => {
  let time = 0;
  const finished = [];
  const thinking = thinkingStatusOf({
    now: () => time,
    onStatus: () => undefined,
    onFinished: (label) => finished.push(label),
  });
  const turn = () => {
    time += 1000;
    thinking.handle({ type: 'thinking' });
    time += 63_000;
    thinking.handle({ type: 'tokens', total: 6300 });
    thinking.handle({ type: 'thinking-end' });
    time += 84_000;
    thinking.handle({ type: 'tokens', total: 19_300 });
    thinking.handle({ type: 'turn-end', durationMs: 148_000, tokens: 19_300 });
  };
  turn();
  turn();
  const lines = ['Überlegt · 63 s · ↓ 6,3k Tokens', 'Bearbeitet · 85 s · ↓ 13k Tokens'];
  assert.deepEqual(finished, [...lines, ...lines]);
});

for (const [place, unnamed] of [
  ['pages/start/anfrage-round-1', 'Schreibt an der Seite'],
  ['components/tor/tor-round-2', 'Schreibt an einer Komponente'],
]) {
  test(`${place}: a direct change is named as a change, an alternative as one`, async (t) => {
    const folder = await mkdtemp(join(tmpdir(), 'studio-agent-status-'));
    t.after(() => rm(folder, { recursive: true, force: true }));
    const statusOf = (file) => agentStatusOf({ type: 'tool', name: 'Write', path: join(folder, place, file) }, folder);
    assert.equal(statusOf('neu.json'), unnamed, 'nothing tells yet what it is');
    await mkdir(join(folder, place), { recursive: true });
    await writeFile(join(folder, place, 'neu.json'), JSON.stringify({ direct: true }));
    await writeFile(join(folder, place, 'ruhig.json'), JSON.stringify({ recommended: true }));
    assert.equal(statusOf('neu.html'), 'Schreibt eine Änderung');
    assert.equal(statusOf('neu.component.ts'), 'Schreibt eine Änderung');
    assert.equal(statusOf('ruhig.html'), 'Zeichnet eine Alternative');
  });
}
