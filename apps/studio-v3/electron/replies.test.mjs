import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { logoRoundOf } from './logo.mjs';
import { REJECT_REPLY, repliesOf } from './replies.mjs';

const fixture = {
  ...JSON.parse(readFileSync(new URL('./fixtures/logo-round-1.json', import.meta.url), 'utf8')),
  replies: ['Mehr Farbe bitte', 'Wirkt mir zu kühl', 'Natürlicher, weniger Technik', 'Etwas hochwertiger bitte'],
};

test('a real round keeps the replies the agent wrote for it', () => {
  const round = logoRoundOf(JSON.stringify(fixture), 1);

  assert.deepEqual(round.replies, fixture.replies.slice(0, 3));
  assert.ok(round.replies.length >= 1 && round.replies.length <= 3);
});

test('a round without replies is refused, so the agent corrects the file', () => {
  const data = { ...fixture };
  delete data.replies;

  assert.throws(() => logoRoundOf(JSON.stringify(data), 1), /"replies" braucht ein bis drei/);
});

test('replies are one to three short, distinct texts; extra ones are dropped', () => {
  assert.deepEqual(repliesOf(['  Mehr Farbe ', 'Weniger streng']), ['Mehr Farbe', 'Weniger streng']);
  assert.deepEqual(repliesOf(['Nur eine']), ['Nur eine']);
  assert.deepEqual(repliesOf(['a', 'b', 'c', 'd', 'e']), ['a', 'b', 'c']);
  assert.throws(() => repliesOf([]), /ein bis drei/);
  assert.throws(() => repliesOf(['Mehr Farbe', ' ']), /replies\[1\] fehlt/);
  assert.throws(() => repliesOf(['Mehr Farbe', 'x'.repeat(61)]), /länger als 60/);
  assert.throws(() => repliesOf(['Mehr Farbe', 'Mehr Farbe']), /anders/);
});

test('an agent chip equal to the fixed reject chip is dropped and does not use a slot', () => {
  assert.deepEqual(repliesOf(['nichts davon', 'Wärmer', 'Kräftiger', 'Dunkler']), ['Wärmer', 'Kräftiger', 'Dunkler']);
  assert.throws(() => repliesOf([REJECT_REPLY]), /mindestens eine Antwort/);
});
