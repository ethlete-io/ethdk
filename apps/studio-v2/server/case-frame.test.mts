import assert from 'node:assert/strict';
import { test } from 'node:test';
import { caseFrameWidthOf, widestReportedOf } from '../src/app/case-frame.mts';

test('a cell without its own width is framed at the narrowest product width', () => {
  assert.equal(caseFrameWidthOf([1440, 390, 768]), 390);
  assert.equal(caseFrameWidthOf([320]), 320);
});

test('a product without widths frames a cell at phone width', () => {
  assert.equal(caseFrameWidthOf([]), 390);
});

test('the shared case width is the widest report once every case reported', () => {
  const reported = new Map([
    ['a', 57],
    ['b', 134],
  ]);

  assert.equal(widestReportedOf(reported, ['a', 'b']), 134);
  assert.equal(widestReportedOf(reported, ['a', 'b', 'c']), null);
  assert.equal(widestReportedOf(reported, []), null);
});

test('cases that rendered nothing report 0 and never frame the group at 0', () => {
  assert.equal(
    widestReportedOf(
      new Map([
        ['a', 0],
        ['b', 80],
      ]),
      ['a', 'b'],
    ),
    80,
  );
  assert.equal(widestReportedOf(new Map([['a', 0]]), ['a']), null);
});
