import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { productsOf } from './studio-ipc.mjs';
import {
  chooseNewProductBase,
  newProductFormAfterSwitch,
  openNewProductForm,
  productEntriesOf,
} from '../src/app/new-product-form.ts';

test('a product switch closes the new-product form and the next opening inherits from the SDK', () => {
  let form = openNewProductForm();
  form = chooseNewProductBase(form, null);
  assert.deepEqual(form, { choosing: true, base: null });

  form = newProductFormAfterSwitch(form);
  assert.equal(form.choosing, false);

  form = openNewProductForm();
  assert.deepEqual(form, { choosing: true, base: 'sdk' });
});

test('a product made with Anlegen is in the select with a readable name before the agent wrote to it', async () => {
  const source = '/home/tom/dev/v3-test-frischling';
  const root = await mkdtemp(join(tmpdir(), 'b1835-'));
  try {
    if (existsSync(source)) await cp(source, root, { recursive: true });
    else {
      for (const [id, name] of [
        ['frischling', 'Frischling'],
        ['teetime', 'TeeTime'],
      ]) {
        await mkdir(join(root, '.ethlete', 'design', id), { recursive: true });
        await writeFile(join(root, '.ethlete', 'design', id, 'product.json'), JSON.stringify({ name }));
      }
    }
    const products = await productsOf(root);
    assert.ok(products.length >= 2);

    const existing = products.map((product) => ({ key: product.id, productId: product.id }));
    const pending = { key: 'new-1797555293224', productId: null };
    const entries = productEntriesOf(products, [...existing, pending]);

    assert.deepEqual(
      entries.find((entry) => entry.key === pending.key),
      { key: pending.key, name: 'Neues Produkt' },
    );
    assert.equal(entries.length, products.length + 1);
    for (const entry of entries) assert.doesNotMatch(entry.name, /^new-\d+$/);

    const bound = productEntriesOf(
      [...products, { id: 'neu', name: 'Neu' }],
      [...existing, { key: pending.key, productId: 'neu' }],
    );
    assert.deepEqual(
      bound.find((entry) => entry.name === 'Neu'),
      { key: pending.key, name: 'Neu' },
    );
    assert.equal(bound.length, products.length + 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
