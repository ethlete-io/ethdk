import assert from 'node:assert/strict';
import { test } from 'node:test';
import { designRefOf, fsUrlOf } from '../src/canvas/design-frame-urls.ts';

test('a rewritten design asset URL maps back to the product-relative path the design source wrote', () => {
  const product = '/tmp/run x/project/.ethlete/design/kino/';

  assert.equal(designRefOf(fsUrlOf(`${product}assets/images/fehlt.png`)), 'assets/images/fehlt.png');
  assert.equal(designRefOf(`${fsUrlOf(`${product}assets/bild ä.svg`)}#icon`), 'assets/bild ä.svg#icon');
  assert.equal(
    designRefOf(`http://127.0.0.1:4321${fsUrlOf(`${product}assets/images/hero.jpg`)}?t=12`),
    'assets/images/hero.jpg',
  );
  assert.equal(designRefOf('assets/images/fehlt.png'), 'assets/images/fehlt.png');
  assert.equal(designRefOf('https://example.com/a.png'), 'https://example.com/a.png');
  assert.equal(designRefOf('/@fs/home/a/node_modules/x/a.png'), '/@fs/home/a/node_modules/x/a.png');
});
