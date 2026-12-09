import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import {
  addSdkCheckout,
  forgetSdkCheckout,
  pickSdkCheckout,
  readSdkCheckouts,
  sdkCheckoutsFileOf,
  sdkRootOf,
} from './sdk-checkouts.mts';

const groundOf = (context: TestContext) => {
  const ground = mkdtempSync(join(tmpdir(), 'studio-v2-sdk-checkouts-'));
  context.after(() => rmSync(ground, { recursive: true, force: true }));
  const checkout = (name: string) => {
    const path = join(ground, name);
    mkdirSync(join(path, '.ethlete', 'design', 'sdk'), { recursive: true });

    return path;
  };
  const config = join(ground, 'config');

  return { ground, checkout, config, file: sdkCheckoutsFileOf({ STUDIO_V2_CONFIG_DIR: config }) };
};

test('an added checkout is kept and picked for the product that added it only', (context) => {
  const { ground, checkout, config, file } = groundOf(context);
  const sdk = checkout('sdk-a');
  const product = join(ground, 'tomflix');

  addSdkCheckout(file, product, sdk);

  assert.equal(sdkRootOf({ STUDIO_V2_CONFIG_DIR: config, STUDIO_V2_PROJECT: product }), sdk);
  assert.equal(sdkRootOf({ STUDIO_V2_CONFIG_DIR: config, STUDIO_V2_PROJECT: join(ground, 'scratch') }), null);
});

test('a folder without SDK design work is refused and the list stays as it was', (context) => {
  const { ground, file } = groundOf(context);
  mkdirSync(join(ground, 'plain'));

  assert.throws(() => addSdkCheckout(file, join(ground, 'tomflix'), join(ground, 'plain')), /kein SDK-Checkout/u);
  assert.deepEqual(readSdkCheckouts(file), { checkouts: [], picks: {} });
});

test('two checkouts stay listed; a pick switches, none clears, forget drops it from every pick', (context) => {
  const { ground, checkout, config, file } = groundOf(context);
  const [a, b] = [checkout('sdk-a'), checkout('sdk-b')];
  const product = join(ground, 'tomflix');
  const env = { STUDIO_V2_CONFIG_DIR: config, STUDIO_V2_PROJECT: product };

  addSdkCheckout(file, product, b);
  addSdkCheckout(file, product, a);
  assert.deepEqual(readSdkCheckouts(file).checkouts, [a, b]);
  assert.equal(sdkRootOf(env), a);

  pickSdkCheckout(file, product, b);
  assert.equal(sdkRootOf(env), b);
  assert.throws(() => pickSdkCheckout(file, product, join(ground, 'other')), /nicht in der Liste/u);

  pickSdkCheckout(file, product, null);
  assert.equal(sdkRootOf(env), null);

  pickSdkCheckout(file, product, b);
  forgetSdkCheckout(file, b);
  assert.deepEqual(readSdkCheckouts(file), { checkouts: [a], picks: {} });
});

test('STUDIO_V2_SDK wins over the list, and empty means none', (context) => {
  const { ground, checkout, config, file } = groundOf(context);
  const product = join(ground, 'tomflix');
  addSdkCheckout(file, product, checkout('sdk-a'));
  const env = { STUDIO_V2_CONFIG_DIR: config, STUDIO_V2_PROJECT: product };

  assert.equal(sdkRootOf({ ...env, STUDIO_V2_SDK: join(ground, 'pinned') }), join(ground, 'pinned'));
  assert.equal(sdkRootOf({ ...env, STUDIO_V2_SDK: '' }), null);
});

test('a picked checkout that lost its SDK design work counts as none', (context) => {
  const { ground, checkout, config, file } = groundOf(context);
  const product = join(ground, 'tomflix');
  const sdk = checkout('sdk-a');
  addSdkCheckout(file, product, sdk);
  rmSync(join(sdk, '.ethlete'), { recursive: true });

  assert.equal(sdkRootOf({ STUDIO_V2_CONFIG_DIR: config, STUDIO_V2_PROJECT: product }), null);
});
