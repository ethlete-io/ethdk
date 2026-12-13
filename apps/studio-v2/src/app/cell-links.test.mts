import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellPartOf, linkTargetOf } from './cell-links.mts';

const STUDIO = 'http://localhost:4600';

test('a site path or a same-origin URL is internal, another host, mailto and tel are external', () => {
  assert.deepEqual(linkTargetOf('/kontakt', STUDIO), { kind: 'internal', path: '/kontakt' });
  assert.deepEqual(linkTargetOf('/kontakt/', STUDIO), { kind: 'internal', path: '/kontakt' });
  assert.deepEqual(linkTargetOf('/', STUDIO), { kind: 'internal', path: '/' });
  assert.deepEqual(linkTargetOf('https://wa.me/491771727220', STUDIO), {
    kind: 'external',
    href: 'https://wa.me/491771727220',
  });
  assert.deepEqual(linkTargetOf('tel:+491771727220', STUDIO), { kind: 'external', href: 'tel:+491771727220' });
  assert.deepEqual(linkTargetOf('mailto:a@b.de', STUDIO), { kind: 'external', href: 'mailto:a@b.de' });
  assert.deepEqual(linkTargetOf('#oben', STUDIO), { kind: 'anchor' });
  assert.deepEqual(linkTargetOf('javascript:void(0)', STUDIO), { kind: 'none' });
  assert.deepEqual(linkTargetOf('', STUDIO), { kind: 'none' });
});

test('a cell key names its part in every key form the cells use', () => {
  const parts = ['pages/start', 'components/site-header', 'components/site'];

  assert.equal(cellPartOf('product-a:pages/start', 'product-a', parts), 'pages/start');
  assert.equal(cellPartOf('product-a:pages:start', 'product-a', parts), 'pages/start');
  assert.equal(cellPartOf('product-a:pages/start:nachher', 'product-a', parts), 'pages/start');
  assert.equal(cellPartOf('product-a:components/site-header', 'product-a', parts), 'components/site-header');
  assert.equal(cellPartOf('product-a/pages-start', 'product-a', parts), null);
  assert.equal(cellPartOf('other:pages/start', 'product-a', parts), null);
});
