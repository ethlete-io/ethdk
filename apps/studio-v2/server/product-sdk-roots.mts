import { existsSync, readdirSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';

/** The real folders the product's own `@ethlete/*` is served from; Vite hands plugins resolved ids, never symlink paths. */
export const productSdkRoots = (projectRoot: string) => {
  const modules = resolve(projectRoot, 'node_modules');
  const scope = resolve(modules, '@ethlete');

  return [
    `${projectRoot}/`,
    `${existsSync(modules) ? realpathSync(modules) : modules}/`,
    ...(existsSync(scope) ? readdirSync(scope).map((name) => `${realpathSync(resolve(scope, name))}/`) : []),
  ];
};
