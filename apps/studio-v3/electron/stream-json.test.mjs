import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { chatParserOf, lineSplitterOf } from './stream-json.mjs';

const fixture = readFileSync(new URL('./fixtures/agent-reply.jsonl', import.meta.url), 'utf8');
const REPLY = 'Frischling ist angelegt, eine Zahnpasta-Website klingt toll! Sag mir kurz, was du schon mitbringst.';

const eventsOf = (chunks) => {
  const split = lineSplitterOf();
  const parse = chatParserOf();

  return chunks.flatMap((chunk) => split(chunk).flatMap(parse));
};

test('a real reply turns into tool, one text and turn-end events', () => {
  const events = eventsOf([fixture]);
  const texts = events.filter((event) => event.type === 'text');

  assert.deepEqual(
    events
      .filter((event) => event.type === 'tool')
      .map((event) => [event.name, event.path?.split('/').slice(-2).join('/')]),
    [
      ['Write', 'frischling/product.json'],
      ['Write', 'start/questions.json'],
    ],
  );
  assert.equal(texts.length, 1);
  assert.equal(texts.at(-1).text, REPLY);
  assert.deepEqual(events.at(-1), {
    type: 'turn-end',
    error: null,
    durationMs: 4337,
    result: 'Frischling ist angelegt, eine Zahnpasta-Website klingt toll! Sag mir kurz, was du schon mitbringst.',
    tokens: 502,
  });
});

test('lines split across chunks parse the same', () => {
  const chunks = fixture.match(/[\s\S]{1,37}/g);

  assert.deepEqual(eventsOf(chunks), eventsOf([fixture]));
});

test('the final assistant message does not repeat the streamed text', () => {
  const lines = fixture.split('\n').filter((line) => !line.includes('"text_delta"'));
  const texts = eventsOf([lines.join('\n')]).filter((event) => event.type === 'text');

  assert.equal(texts.at(-1).text, REPLY);
});

test('what the agent says between two tools never reaches the chat, only its last text does', () => {
  const said = (id, text) => ({ type: 'assistant', message: { id, content: [{ type: 'text', text }] } });
  const wrote = { type: 'tool_use', id: 't', name: 'Edit', input: { file_path: 'start/questions.json' } };
  const lines = [
    ...streamedBlocksOf('m1', ['Eine Antwort fehlt, ich ergänze sie.']),
    { type: 'assistant', message: { id: 'm1', content: [wrote] } },
    said('m2', 'Was hast du schon?'),
    { type: 'result', is_error: false },
    said('m3', 'Gut.'),
    { type: 'result', is_error: false },
  ];
  const texts = eventsOf(lines.map((line) => `${JSON.stringify(line)}\n`)).filter(({ type }) => type === 'text');

  assert.deepEqual(
    texts.map(({ text }) => text),
    ['Was hast du schon?', 'Gut.'],
  );
});

test('an authentication failure ends the turn with the login hint', () => {
  const events = eventsOf([
    `${JSON.stringify({ type: 'assistant', error: 'authentication_failed', message: { id: 'm1', content: [] } })}\n`,
    `${JSON.stringify({ type: 'result', is_error: true, result: 'Invalid API key' })}\n`,
  ]);

  assert.equal(events.length, 1);
  assert.match(events[0].error, /nicht angemeldet/);
  assert.doesNotMatch(events[0].error, /CLAUDE_CONFIG_DIR|claude-second/);
});

test('broken and unknown lines are ignored', () => {
  assert.deepEqual(eventsOf(['not json\n{"type":"system","subtype":"init"}\n']), []);
});

const streamedBlocksOf = (messageId, blocks) => [
  { type: 'stream_event', event: { type: 'message_start', message: { id: messageId } } },
  ...blocks.flatMap((text, index) => [
    { type: 'stream_event', event: { type: 'content_block_start', index, content_block: { type: 'text', text: '' } } },
    { type: 'stream_event', event: { type: 'content_block_delta', index, delta: { type: 'text_delta', text } } },
    { type: 'stream_event', event: { type: 'content_block_stop', index } },
  ]),
  {
    type: 'assistant',
    message: { id: messageId, content: blocks.map((text) => ({ type: 'text', text })) },
  },
];

test('two text blocks of one message stay apart in the streamed and the final text', () => {
  const events = eventsOf([
    streamedBlocksOf('msg_a', ['Erster Block.', 'Zweiter Block.'])
      .map((l) => JSON.stringify(l))
      .join('\n') + '\n{"type":"result","is_error":false}\n',
  ]);
  const texts = events.filter((event) => event.type === 'text');

  assert.equal(texts.at(-1).text, 'Erster Block.\n\nZweiter Block.');
  assert.ok(texts.some((event) => event.text === 'Erster Block.\n\nZweiter Block.' && event.id === 'msg_a'));
  assert.ok(texts.every((event) => !event.text.includes('Block.Zweiter')));
});
