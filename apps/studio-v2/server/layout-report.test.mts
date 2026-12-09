import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutReportOf } from '../src/app/layout-report.mts';

const input = (sketchKey: string) => ({ sketchKey, direction: 'a', frameWidth: 320, elements: [] });

test('a sketch cell reports its layout under product and sketch', () => {
  assert.deepEqual(layoutReportOf(input('saitenatelier/header-sketch')), {
    product: 'saitenatelier',
    sketch: 'header-sketch',
    direction: 'a',
    cell: 'w320',
    elements: [],
  });
});

test('a before/after comparison cell reports nothing', () => {
  assert.equal(layoutReportOf(input('saitenatelier/components-site-header:vorher')), null);
  assert.equal(layoutReportOf(input('saitenatelier/components-site-header:nachher')), null);
});

test('a user change pair cell reports nothing', () => {
  assert.equal(layoutReportOf(input('saitenatelier:components-site-header')), null);
});
