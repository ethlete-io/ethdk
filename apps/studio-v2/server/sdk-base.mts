import { createJiti } from 'jiti';
import type * as Base from '../../../libs/studio/src/lib/design/system/sdk-base.ts';

const { SDK_BASE, baseOf, buildsOnSdk, isSdkRule } = createJiti(import.meta.url)(
  '../../../libs/studio/src/lib/design/system/sdk-base.ts',
) as typeof Base;

export { SDK_BASE, baseOf, buildsOnSdk, isSdkRule };
