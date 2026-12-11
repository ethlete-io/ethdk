/** The `base` value of a product that builds on the Ethlete SDK. */
export const SDK_BASE = '@ethlete/components';

/** The check ids that only apply to a product built on the SDK. */
export const SDK_RULE_IDS = [
  'drawn-button',
  'bare-tag-hits-sdk',
  'unused-sdk-import',
  'sdk-theming',
  'SURFACE-LEVELS',
  'SURFACE-NAMES',
  'CONTRAST',
] as const;

/** The base of a product's config entry: `'sdk'` for the SDK base, otherwise `null` (a missing key or a path base). */
export const baseOf = (entry: { base?: string } | null | undefined): 'sdk' | null =>
  entry?.base === SDK_BASE ? 'sdk' : null;

/** Whether the product's config entry builds on the SDK. */
export const buildsOnSdk = (entry: { base?: string } | null | undefined) => baseOf(entry) === 'sdk';

/** Whether a check id only applies to a product built on the SDK. */
export const isSdkRule = (id: string) => (SDK_RULE_IDS as readonly string[]).includes(id);
