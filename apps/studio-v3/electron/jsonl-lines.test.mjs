import assert from 'node:assert/strict';
import { test } from 'node:test';
import { completeJsonlLines } from './jsonl-lines.mjs';

test('a half written last line is left out until its newline arrives', () => {
  const full = JSON.stringify({ argv: ['x'.repeat(100)] });

  assert.deepEqual(completeJsonlLines(`{"a":1}\n${full.slice(0, 40)}`), [{ a: 1 }]);
  assert.deepEqual(completeJsonlLines(`{"a":1}\n${full}\n`), [{ a: 1 }, JSON.parse(full)]);
  assert.deepEqual(completeJsonlLines(''), []);
});
