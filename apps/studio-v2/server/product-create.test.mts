import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { createProduct, productBasesOf } from './product-create.mts';

const projectOf = (context: TestContext, withSdk: boolean) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-v2-product-create-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, '.ethlete', 'design'), { recursive: true });
  writeFileSync(join(root, 'package.json'), '{}');
  if (withSdk) {
    const sdk = join(root, 'node_modules', '@ethlete', 'components');
    mkdirSync(join(sdk, 'fesm2022'), { recursive: true });
    writeFileSync(join(sdk, 'package.json'), '{"name":"@ethlete/components","version":"0.0.0"}');
  }

  return root;
};

const configOf = (root: string) =>
  JSON.parse(readFileSync(join(root, '.ethlete', 'design', 'config.json'), 'utf8')) as Record<string, unknown>;

test('a product with the SDK base gets the folder and base "@ethlete/components"', (context) => {
  const root = projectOf(context, true);

  const view = createProduct(root, { name: 'shop', base: 'sdk' });

  assert.deepEqual(configOf(root), { products: { shop: { base: '@ethlete/components' } } });
  assert.ok(existsSync(join(root, '.ethlete', 'design', 'shop')));
  assert.equal(view.bases['shop'], 'sdk');
});

test('a product without a base gets the folder and an entry with no base key', (context) => {
  const root = projectOf(context, false);

  const view = createProduct(root, { name: 'plain', base: null });

  assert.deepEqual(configOf(root), { products: { plain: {} } });
  assert.ok(existsSync(join(root, '.ethlete', 'design', 'plain')));
  assert.equal(view.bases['plain'], null);
});

test('other config keys and products stay as they were', (context) => {
  const root = projectOf(context, false);
  const file = join(root, '.ethlete', 'design', 'config.json');
  writeFileSync(file, JSON.stringify({ title: 'x', products: { old: { base: '@ethlete/components' } } }));

  createProduct(root, { name: 'plain', base: null });

  assert.deepEqual(configOf(root), { title: 'x', products: { old: { base: '@ethlete/components' }, plain: {} } });
  assert.equal(productBasesOf(root).bases['old'], 'sdk');
});

test('a taken name, a bad name and an SDK base without the SDK are refused and write nothing', (context) => {
  const root = projectOf(context, false);
  createProduct(root, { name: 'plain', base: null });
  const before = readFileSync(join(root, '.ethlete', 'design', 'config.json'), 'utf8');

  assert.throws(() => createProduct(root, { name: 'plain', base: null }), /gibt es schon/u);
  assert.throws(() => createProduct(root, { name: '../x', base: null }), /Name/u);
  assert.throws(() => createProduct(root, { name: 'shop', base: 'sdk' }), /yarn add @ethlete\/components/u);
  assert.equal(readFileSync(join(root, '.ethlete', 'design', 'config.json'), 'utf8'), before);
  assert.ok(!existsSync(join(root, '.ethlete', 'design', 'shop')));
});
