import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { productSdkRoots } from './product-sdk-roots.mts';

test('an @ethlete package linked from outside the product counts as the product SDK', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'sdk-roots-')));
  const installed = join(root, 'store', 'components');
  const project = join(root, 'shop');

  mkdirSync(installed, { recursive: true });
  mkdirSync(join(project, 'node_modules', '@ethlete'), { recursive: true });
  symlinkSync(installed, join(project, 'node_modules', '@ethlete', 'components'));

  const roots = productSdkRoots(project);

  assert.ok(roots.some((path) => `${installed}/fesm2022/ethlete-components.mjs`.startsWith(path)));
});
