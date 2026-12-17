import assert from 'node:assert/strict';
import { test } from 'node:test';
import { claimedByOthersOf, createdProductOf, writtenProductOf } from './product-claim.mjs';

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

test('a chat that wrote into Alpha is not handed Beta, and a folder another chat holds is not claimed twice', () => {
  const products = [{ id: 'old' }, { id: 'alpha' }, { id: 'beta' }];
  assert.equal(createdProductOf({ products, written: 'beta', claimedByOthers: new Set(['alpha']) })?.id, 'beta');
  assert.equal(createdProductOf({ products, written: 'alpha', claimedByOthers: new Set(['alpha']) }), null);
  assert.equal(createdProductOf({ products: [{ id: 'old' }], written: 'beta', claimedByOthers: new Set() }), null);
});

test('a kickoff that wrote nothing claims no new folder', () => {
  const products = [{ id: 'old' }, { id: 'copied' }];

  assert.equal(createdProductOf({ products, written: null, claimedByOthers: new Set() }), null);
});

test('the folders other chats hold are their product and their first write, never the own ones', () => {
  const self = { productId: null, written: 'alpha' };
  const sessions = [self, { productId: 'old', written: null }, { productId: null, written: 'beta' }];

  assert.deepEqual([...claimedByOthersOf(sessions, self)], ['old', 'beta']);
});
