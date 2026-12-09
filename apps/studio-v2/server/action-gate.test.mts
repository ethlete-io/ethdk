import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Subject } from 'rxjs';
import { createActionGate } from '../src/app/action-gate.mts';

test('a second request while the first awaits its reply is not sent', () => {
  const { run: gate } = createActionGate();
  const reply = new Subject<string>();
  let posts = 0;
  const post = () => {
    posts += 1;

    return reply;
  };

  gate(post).subscribe();
  gate(post).subscribe();

  assert.equal(posts, 1);

  reply.next('ok');
  reply.complete();
  gate(post).subscribe();

  assert.equal(posts, 2);
});

test('a failed request frees the gate', () => {
  const { run: gate } = createActionGate();
  const reply = new Subject<string>();
  let posts = 0;
  const post = () => {
    posts += 1;

    return reply;
  };

  gate(post).subscribe({ error: () => undefined });
  reply.error(new Error('409'));
  gate(post).subscribe({ error: () => undefined });

  assert.equal(posts, 2);
});
