import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseNewProductBase, newProductFormAfterSwitch, openNewProductForm } from '../src/app/new-product-form.ts';

test('a product switch closes the new-product form and the next opening inherits from the SDK', () => {
  let form = openNewProductForm();
  form = chooseNewProductBase(form, null);
  assert.deepEqual(form, { choosing: true, base: null });

  form = newProductFormAfterSwitch(form);
  assert.equal(form.choosing, false);

  form = openNewProductForm();
  assert.deepEqual(form, { choosing: true, base: 'sdk' });
});
