import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createJiti } from 'jiti';
import type * as Base from '../../../libs/studio/src/lib/design/system/sdk-base.ts';

type ConfigJson = { products?: Record<string, { base?: string }> };

const { SDK_BASE, baseOf, buildsOnSdk, isSdkRule } = createJiti(import.meta.url)(
  '../../../libs/studio/src/lib/design/system/sdk-base.ts',
) as typeof Base;

export { SDK_BASE, baseOf, buildsOnSdk, isSdkRule };

export const baseOfProduct = (designRoot: string, product: string) => {
  const file = join(designRoot, 'config.json');

  return baseOf(existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as ConfigJson).products?.[product] : null);
};
