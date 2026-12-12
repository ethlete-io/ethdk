import assert from 'node:assert/strict';
import { test } from 'node:test';
import { caseFrameWidthOf } from '../src/app/case-frame.mts';

test('a cell without its own width is framed at the narrowest product width', () => {
  assert.equal(caseFrameWidthOf([1440, 390, 768]), 390);
  assert.equal(caseFrameWidthOf([320]), 320);
});

test('a product without widths frames a cell at phone width', () => {
  assert.equal(caseFrameWidthOf([]), 390);
});
