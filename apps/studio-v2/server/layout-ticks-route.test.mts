import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutTicksRequestOf } from './layout-ticks-route.mts';

test('a request names the product, the sketch and the direction, and sweeps the page by default', () => {
  assert.deepEqual(layoutTicksRequestOf('/?product=tomflix&sketch=pages-start&direction=b'), {
    product: 'tomflix',
    target: { sketch: 'pages-start', direction: 'b' },
    mode: 'page',
  });
  assert.deepEqual(
    layoutTicksRequestOf('/?product=tomflix&sketch=film-card&direction=a&mode=container')?.mode,
    'container',
  );
});

test('a request without a target or with a path in a name is refused', () => {
  assert.equal(layoutTicksRequestOf('/?product=tomflix&sketch=pages-start'), null);
  assert.equal(layoutTicksRequestOf('/?product=..&sketch=pages-start&direction=b'), null);
  assert.equal(layoutTicksRequestOf('/?product=tomflix&sketch=a/b&direction=b'), null);
  assert.equal(layoutTicksRequestOf('/?product=tomflix&sketch=pages-start&direction=b&mode=window'), null);
});
