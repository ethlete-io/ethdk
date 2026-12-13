import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freeWidthMarksOf, freeWidthOf, layoutTicksUrlOf } from './free-width.mts';
import { layoutTicksRequestOf } from '../../server/layout-ticks-route.mts';

test('a dragged width stays a whole pixel inside 320..1920', () => {
  assert.deepEqual(
    [100, 320, 600.6, 1920, 2400, Number.NaN].map((width) => freeWidthOf(width)),
    [320, 320, 601, 1920, 1920, 320],
  );
});

test('each measured tick inside the sweep becomes one labelled mark, in order', () => {
  assert.deepEqual(freeWidthMarksOf([1024, 600, 600, 200, 1920, 2000]), [
    { value: 600, label: '600' },
    { value: 1024, label: '1024' },
    { value: 1920, label: '1920' },
  ]);
});

test('the ticks request of a frei cell names its product, sketch and direction', () => {
  assert.deepEqual(
    layoutTicksRequestOf(layoutTicksUrlOf('tomflix/pages-start', 'b').replace('/api/layout-ticks', '')),
    {
      product: 'tomflix',
      target: { sketch: 'pages-start', direction: 'b' },
      mode: 'page',
    },
  );
});
