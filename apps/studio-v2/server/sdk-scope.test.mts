import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolvesProductSdk } from '../src/app/sdk-scope.mts';

const scope = { workspaceRoot: '/work/sdk/', projectRoot: '/work/tomflix' };

test('a rebuilt SDK part in the workspace design root draws the workspace SDK', () => {
  const after = '/work/sdk/.ethlete/design/sdk/rebuilds/20261209T020136Z-8d38b6d3/after/direction.component.ts';

  assert.equal(resolvesProductSdk(after, scope), false);
});

test("a product part and the product's installed SDK draw the product SDK", () => {
  assert.equal(
    resolvesProductSdk('/work/tomflix/.ethlete/design/tomflix/sketches/a/a/direction.component.ts', scope),
    true,
  );
  assert.equal(resolvesProductSdk('/work/tomflix/node_modules/@ethlete/components/fesm2022/x.mjs', scope), true);
});

test('a product inside the workspace draws the product SDK only from its own folder', () => {
  const inside = { workspaceRoot: '/work/sdk/', projectRoot: '/work/sdk/apps/demo' };

  assert.equal(resolvesProductSdk('/work/sdk/apps/demo/.ethlete/design/demo/a/direction.component.ts', inside), true);
  assert.equal(resolvesProductSdk('/work/sdk/.ethlete/design/sdk/sketches/a/a/direction.component.ts', inside), false);
});
