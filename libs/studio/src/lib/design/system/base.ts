import { existsSync, readFileSync } from 'fs';
import { basename, dirname, resolve } from 'path';
import { DesignConfig, DesignProduct } from '../design-config';
import { Problem } from './problem';
import { SDK_BASE } from './sdk-base';

/** A product folder together with its entry in the `config.json` that declares it. */
export type ProductSource = { name: string; dir: string; config: DesignProduct; configFile: string };

const BUILT_IN_BASES: Record<string, string[]> = {
  [SDK_BASE]: ['node_modules/@ethlete/components/design/sdk', 'node_modules/@ethlete/components/.design-base/sdk'],
};

export const isBuiltInBase = (base: string) => base in BUILT_IN_BASES;

const installedAbove = (dir: string, installed: string[]): string | null => {
  const found = installed.map((path) => resolve(dir, path)).find((candidate) => existsSync(candidate));

  if (found) return found;

  const parent = dirname(dir);

  return parent === dir ? null : installedAbove(parent, installed);
};

/** The folder of `base`: for a built-in base the design system its installed package ships. Throws when none is installed. */
export const baseDirOf = (options: { target: string; base: string }) => {
  const installed = BUILT_IN_BASES[options.base];

  if (!installed) return resolve(options.target, options.base);

  const start = resolve(options.target);
  const dir = installedAbove(start, installed);

  if (dir) return dir;

  throw new Error(
    `base "${options.base}" is not installed: found none of ${installed.join(', ')} in ${start} or a parent folder`,
  );
};

const configFileAbove = (dir: string): string | null => {
  const file = resolve(dir, 'config.json');

  if (existsSync(file)) return file;

  const parent = dirname(dir);

  return parent === dir ? null : configFileAbove(parent);
};

/**
 * The base a product extends. Its settings come from the `config.json` of the workspace that
 * holds the base folder, under the folder's own name.
 */
export const loadBase = (options: { target: string; base: string; configFile: string }) => {
  const { target, base, configFile } = options;
  const dir = baseDirOf({ target, base });
  const problem = (message: string) => ({ base: null, problems: [{ rule: 'BASE', file: configFile, message }] });

  if (!existsSync(dir)) return problem(`base "${base}" is no folder (${dir})`);

  const baseConfigFile = configFileAbove(dirname(dir));

  if (!baseConfigFile) return problem(`base "${base}" lies in no folder with a config.json`);

  const name = basename(dir);
  const config = (JSON.parse(readFileSync(baseConfigFile, 'utf8')) as DesignConfig).products?.[name];

  if (!config) return problem(`base "${base}": ${baseConfigFile} declares no product "${name}"`);
  if (config.base) return problem(`base "${base}" extends "${config.base}", but a base has no base of its own`);

  const source: ProductSource = { name, dir, config, configFile: baseConfigFile };
  const problems: Problem[] = [];

  return { base: source, problems };
};
