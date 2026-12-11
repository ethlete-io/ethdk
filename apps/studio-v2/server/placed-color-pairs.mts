import * as compiler from '@angular/compiler';
import { createJiti } from 'jiti';
import { join } from 'node:path';
import type * as Walk from '../../../libs/studio/src/lib/design/system/placed-color-pairs.ts';

// Plain node (the agent CLI loads this through sketch-store) cannot load the CommonJS-typed lib .ts sources itself.
const { placedColorPairsWith } = createJiti(import.meta.url)(
  '../../../libs/studio/src/lib/design/system/placed-color-pairs.ts',
) as typeof Walk;

/** The colour themes the merged parts of `product` are placed in, each with the surface it sits on at that place. */
export const placedColorPairsOf = (designRoot: string, product: string) =>
  placedColorPairsWith(compiler, join(designRoot, product));
