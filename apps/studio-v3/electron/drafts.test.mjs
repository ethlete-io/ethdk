import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sendLabelOf } from '../src/app/comment-drafts.ts';

test('the send button names how many comment drafts go along', () => {
  assert.equal(sendLabelOf(0), 'Senden');
  assert.equal(sendLabelOf(1), '1 Kommentar senden');
  assert.equal(sendLabelOf(3), '3 Kommentare senden');
});
