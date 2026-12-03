import { createRequire } from 'node:module';
// eslint-disable-next-line ethlete/no-type-only-import -- A runtime import would load the compiler during startup.
import type ts from 'typescript';

export type { ts };

const requireFromHere = createRequire(__filename);
let typescript: typeof ts | undefined;

export const loadTypeScript = (): typeof ts => (typescript ??= requireFromHere('typescript') as typeof ts);
