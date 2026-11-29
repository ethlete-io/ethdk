import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** The env var the cli's `et design` forwarder reads, as `STUDIO_DESIGN_ENV` in libs/cli names it. */
export const STUDIO_DESIGN_ENV = 'ETHLETE_STUDIO_DESIGN';

/** Where `node tools/scripts/design-cli-runtime.mjs` writes the design tool that Studio bundles. */
export const DESIGN_RUNTIME_ENTRY = 'dist/apps/ethlete-studio/cli-runtime/src/bin.js';

/** The design tool of the SDK build in `sdk`; throws when that build has none. */
export const designToolOf = (sdk, exists = existsSync) => {
  const entry = join(sdk, DESIGN_RUNTIME_ENTRY);
  if (!exists(entry)) {
    throw new Error(`${entry} is missing: build it with \`node tools/scripts/design-cli-runtime.mjs\` in ${sdk}`);
  }
  return entry;
};

/** `env` with `et design` pointed at `entry`, for the run's own commands and for sandbox.sh. */
export const designEnvOf = (entry, env = process.env) => ({ ...env, [STUDIO_DESIGN_ENV]: entry });
