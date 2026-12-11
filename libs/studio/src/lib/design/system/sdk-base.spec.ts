import { describe, expect, it } from 'vitest';
import { SDK_BASE, baseOf, buildsOnSdk, isSdkRule } from './sdk-base';

describe('sdk-base', () => {
  it('reads a missing key as no base', () => {
    expect(baseOf({})).toBeNull();
    expect(baseOf(undefined)).toBeNull();
    expect(buildsOnSdk({})).toBe(false);
  });

  it('reads the SDK base', () => {
    expect(baseOf({ base: SDK_BASE })).toBe('sdk');
    expect(buildsOnSdk({ base: SDK_BASE })).toBe(true);
  });

  it('reads the v1 path base as no base', () => {
    expect(baseOf({ base: '.ethlete/design/sdk' })).toBeNull();
    expect(buildsOnSdk({ base: '.ethlete/design/sdk' })).toBe(false);
  });

  it('knows the SDK-only rules', () => {
    expect(isSdkRule('sdk-theming')).toBe(true);
    expect(isSdkRule('type-error')).toBe(false);
  });
});
