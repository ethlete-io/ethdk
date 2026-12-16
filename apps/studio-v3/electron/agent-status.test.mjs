import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { agentStatusOf } from './agent-status.mjs';
import { chatParserOf } from './stream-json.mjs';

const lines = readFileSync(new URL('./fixtures/agent-steps.jsonl', import.meta.url), 'utf8')
  .split('\n')
  .filter(Boolean);
const productFolder = JSON.parse(lines[0]).cwd;

test('a real run names each step the agent takes, turn by turn', () => {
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
      'Überlegt',
      'Schreibt Farbvorschläge',
      'Schreibt die Antwort',
    ],
    ['Liest die Farben', 'Schreibt Schriftvorschläge', 'Schreibt die Antwort'],
    ['Liest die Schrift', 'Überlegt', 'Schreibt Abstandsvorschläge', 'Schreibt die Antwort'],
    ['Schreibt die Antwort'],
    [],
  ]);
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
