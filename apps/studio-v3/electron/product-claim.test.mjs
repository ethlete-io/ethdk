import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createdProductOf, writtenProductOf } from './product-claim.mjs';

const root = '/p/.ethlete/design';
const known = new Set(['old']);

test('a write into a new product folder names that product', () => {
  const write = (path, name = 'Write') => writtenProductOf({ type: 'tool', name, path }, root, known);
  assert.equal(write(`${root}/alpha/product.json`), 'alpha');
  assert.equal(write(`${root}/alpha/start/brief.json`, 'Edit'), 'alpha');
  assert.equal(write(`${root}/old/product.json`), null);
  assert.equal(write(`${root}/config.json`), null);
  assert.equal(write('/elsewhere/x/product.json'), null);
  assert.equal(writtenProductOf({ type: 'tool', name: 'Read', path: `${root}/alpha/product.json` }, root, known), null);
});

test('a chat that wrote into Alpha is not handed Beta, and a folder another chat claimed is skipped', () => {
  const products = [{ id: 'old' }, { id: 'alpha' }, { id: 'beta' }];
  assert.equal(createdProductOf({ products, written: 'beta', known, claimedByOthers: new Set(['alpha']) })?.id, 'beta');
  assert.equal(
    createdProductOf({ products, written: 'beta', known: new Set(), claimedByOthers: new Set() })?.id,
    'beta',
  );
  assert.equal(
    createdProductOf({
      products: [{ id: 'old' }, { id: 'alpha' }],
      written: 'beta',
      known,
      claimedByOthers: new Set(),
    }),
    null,
  );
  assert.equal(createdProductOf({ products, written: null, known, claimedByOthers: new Set(['alpha']) })?.id, 'beta');
  assert.equal(createdProductOf({ products, written: null, known, claimedByOthers: new Set(['alpha', 'beta']) }), null);
});
