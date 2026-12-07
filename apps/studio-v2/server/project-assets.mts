import { existsSync } from 'node:fs';
import { join, sep } from 'node:path';
import type { Plugin } from 'vite';

const DESIGN_DIR = `${sep}.ethlete${sep}design${sep}`;
const ASSET_IMPORT = /^@assets\/(.+?)(\?.*)?$/u;

/** The `assets` folder of the product a file under `.ethlete/design/<product>/` belongs to. */
export const productAssetsDirOf = (file: string) => {
  const at = file.lastIndexOf(DESIGN_DIR);
  const product = at === -1 ? undefined : file.slice(at + DESIGN_DIR.length).split(sep)[0];

  return product ? join(file.slice(0, at + DESIGN_DIR.length), product, 'assets') : null;
};

/** The file an `@assets/*` import points to, or null when the specifier is no asset import or the file is missing. */
export const assetFileOf = (specifier: string, importer: string) => {
  const name = ASSET_IMPORT.exec(specifier)?.[1];
  const dir = productAssetsDirOf(importer);
  const file = name && dir ? join(dir, name) : null;

  return file && existsSync(file) ? file : null;
};

export const projectAssets = (): Plugin => ({
  name: 'studio-v2-project-assets',
  enforce: 'pre',
  async resolveId(id, importer, options) {
    if (!importer || !id.startsWith('@assets/')) return null;

    const file = assetFileOf(id, importer);

    return file
      ? this.resolve(file + (ASSET_IMPORT.exec(id)?.[2] ?? ''), importer, { ...options, skipSelf: true })
      : null;
  },
});
