import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { productsOf } from './product-state.mjs';
import {
  chooseNewProductBase,
  newProductFormAfterSwitch,
  openNewProductForm,
  rememberedStepOf,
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

test('a product.json with a blank name reads as Neues Produkt, never its folder id', async () => {
  const root = await mkdtemp(join(tmpdir(), 'b1842-'));
  try {
    await mkdir(join(root, '.ethlete', 'design', 'new-1797555293224'), { recursive: true });
    await writeFile(join(root, '.ethlete', 'design', 'new-1797555293224', 'product.json'), '{"name":""}');
    await mkdir(join(root, '.ethlete', 'design', 'spaces'), { recursive: true });
    await writeFile(join(root, '.ethlete', 'design', 'spaces', 'product.json'), '{"name":"   "}');
    const products = await productsOf(root);

    assert.deepEqual(
      products.map((product) => product.name),
      ['Neues Produkt', 'Neues Produkt'],
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a second pending chat reads Neues Produkt 2, the first stays plain', () => {
  const entries = productEntriesOf(
    [],
    [
      { key: 'new-1', productId: null },
      { key: 'new-2', productId: null },
    ],
  );

  assert.deepEqual(
    entries.map((entry) => entry.name),
    ['Neues Produkt', 'Neues Produkt 2'],
  );
});

test('a chat that bound to a new product finds the step remembered under the product id', () => {
  const steps = { alpha: 'icons', beta: 'logo' };

  assert.equal(rememberedStepOf(steps, { key: 'new-1797555293224', productId: 'alpha' }), 'icons');
  assert.equal(rememberedStepOf(steps, { key: 'beta', productId: 'beta' }), 'logo');
  assert.equal(rememberedStepOf(steps, { key: 'new-2', productId: null }), undefined);
});
