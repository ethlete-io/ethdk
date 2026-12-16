import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { directionRoundOf } from './directions.mjs';
import { repliesOf } from './replies.mjs';

const fixture = readFileSync(new URL('./fixtures/round-replies.json', import.meta.url), 'utf8');

test('a real round keeps the replies the agent wrote for it', () => {
  const round = directionRoundOf(fixture, 1);

  assert.deepEqual(round.replies, JSON.parse(fixture).replies);
  assert.ok(round.replies.length >= 2 && round.replies.length <= 4);
});

test('a round without replies is refused, so the agent corrects the file', () => {
  const data = JSON.parse(fixture);
  delete data.replies;

  assert.throws(() => directionRoundOf(JSON.stringify(data), 1), /"replies" braucht zwei bis vier/);
});

test('replies are two to four short, distinct texts', () => {
  assert.deepEqual(repliesOf(['  Mehr Farbe ', 'Weniger streng']), ['Mehr Farbe', 'Weniger streng']);
  assert.throws(() => repliesOf(['Nur eine']), /zwei bis vier/);
  assert.throws(() => repliesOf(['a', 'b', 'c', 'd', 'e']), /zwei bis vier/);
  assert.throws(() => repliesOf(['Mehr Farbe', ' ']), /replies\[1\] fehlt/);
  assert.throws(() => repliesOf(['Mehr Farbe', 'x'.repeat(61)]), /länger als 60/);
  assert.throws(() => repliesOf(['Mehr Farbe', 'Mehr Farbe']), /anders/);
});
