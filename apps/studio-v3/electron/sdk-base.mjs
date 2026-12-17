import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export const SDK_BASE = '@ethlete/components';

const configOf = (root) => join(root, 'config.json');

const readConfig = (root) =>
  readFile(configOf(root), 'utf8').then(
    (text) => JSON.parse(text),
    () => ({}),
  );

/** The base of a product from `<design root>/config.json`: `'sdk'` only for the exact SDK base value, else null. */
export const baseOf = async (root, productId) =>
  (await readConfig(root)).products?.[productId]?.base === SDK_BASE ? 'sdk' : null;

/** Stores the base of a product in `<design root>/config.json`: the SDK base as its package name, standalone by omitting `base`. */
export async function storeBase(root, productId, base) {
  if (base !== 'sdk' && base !== null) throw new Error(`Basis "${base}" gibt es nicht, erlaubt sind sdk und null`);
  const config = await readConfig(root);
  const entry = { ...config.products?.[productId] };
  delete entry.base;
  const next = {
    ...config,
    products: { ...config.products, [productId]: base === 'sdk' ? { ...entry, base: SDK_BASE } : entry },
  };
  await mkdir(dirname(configOf(root)), { recursive: true });
  const temporary = `${configOf(root)}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`);
  await rename(temporary, configOf(root));
}
