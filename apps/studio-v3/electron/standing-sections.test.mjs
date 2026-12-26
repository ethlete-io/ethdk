import assert from 'node:assert/strict';
import { test } from 'node:test';
import { begunSteps, endedSteps } from '../src/app/standing-sections.ts';

const both = { up: true, down: true };
const pageOf = (...ids) => ({
  component: { file: 'page.component.ts', unknownElements: [] },
  sections: ids.map((id) => ({ id })),
  moves: Object.fromEntries(ids.filter((id) => id !== 'top').map((id) => [id, both])),
});
const start = pageOf('top', 'a', 'b', 'c');
const down = (section) => ({ kind: 'move', section, delta: 1 });
const begin = (steps, change, page = start, mark = 1) => begunSteps(steps, { page, change, mark });
const end = (steps, page, isWritten = true, mark = 1) => endedSteps(steps, { page, mark, isWritten });

test('a second move starts from the first one, before Studio has read either', () => {
  const second = begin(begin(null, down('a')), down('a'));
  assert.deepEqual(second.order, ['top', 'b', 'c', 'a']);
  const first = end(second, start);
  assert.deepEqual([first.order, first.held], [['top', 'b', 'c', 'a'], true]);
  const read = end(first, pageOf('top', 'b', 'c', 'a'));
  assert.deepEqual([read.order, read.held], [['top', 'b', 'c', 'a'], false]);
});

test('a move that was not written goes back to the page as Studio read it', () => {
  const failed = end(begin(null, down('a')), start, false);
  assert.deepEqual([failed.order, failed.held], [['top', 'a', 'b', 'c'], false]);
  assert.equal(begin(failed, { kind: 'undo' }), null);
});

test('undo and redo know a move and a left out section', () => {
  const dropped = end(begin(null, { kind: 'drop', section: 'b' }), pageOf('top', 'a', 'c'));
  const undone = begin(dropped, { kind: 'undo' }, pageOf('top', 'a', 'c'));
  assert.deepEqual([undone.order, undone.left], [['top', 'a', 'b', 'c'], []]);
  const redone = begin(end(undone, start), { kind: 'redo' });
  assert.deepEqual([redone.order, redone.left], [['top', 'a', 'c'], ['b']]);
});

test('Studio foretells no undo of what it did not do, no move of a fixed section and none past the end', () => {
  const moved = end(begin(null, down('a')), pageOf('top', 'b', 'a', 'c'));
  assert.equal(begin(moved, { kind: 'undo' }, pageOf('top', 'b', 'a', 'c'), 2), null);
  assert.equal(begin(moved, { kind: 'go' }, pageOf('top', 'b', 'a', 'c')), null);
  assert.equal(begin(null, down('top')), null);
  assert.equal(begin(null, down('c')), null);
});
