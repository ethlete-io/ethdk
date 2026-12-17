import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export const SDK_BASE = '@ethlete/components';

const writes = new Map();

const configOf = (root) => join(root, 'config.json');

const readConfig = (root) =>
  readFile(configOf(root), 'utf8').then(
    (text) => JSON.parse(text),
    () => ({}),
  );

/** The base of a product from `<design root>/config.json`: `'sdk'` only for the exact SDK base value, else null. */
export const baseOf = async (root, productId) => {
  const config = await readConfig(root).catch(() => ({}));

  return config.products?.[productId]?.base === SDK_BASE ? 'sdk' : null;
};

/** Stores the base of a product in `<design root>/config.json`: the SDK base as its package name, standalone by omitting `base`. */
export function storeBase(root, productId, base) {
  if (base !== 'sdk' && base !== null)
    return Promise.reject(new Error(`Basis "${base}" gibt es nicht, erlaubt sind sdk und null`));
  const previous = writes.get(root) ?? Promise.resolve();
  const next = previous.then(() => write(root, productId, base));
  const tail = next.catch(() => undefined);
  writes.set(root, tail);
  void tail.then(() => {
    if (writes.get(root) === tail) writes.delete(root);
  });

  return next;
}

async function write(root, productId, base) {
  const config = await readConfig(root);
  const entry = { ...config.products?.[productId] };
  delete entry.base;
  const changed = {
    ...config,
    products: { ...config.products, [productId]: base === 'sdk' ? { ...entry, base: SDK_BASE } : entry },
  };
  await mkdir(dirname(configOf(root)), { recursive: true });
  const temporary = `${configOf(root)}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(changed, null, 2)}\n`);
  await rename(temporary, configOf(root));
}

/** Stores the base like `storeBase`, but hands a failure to `report` instead of rejecting, for callers that cannot await. */
export const storeBaseReporting = (root, productId, base, report) =>
  storeBase(root, productId, base).catch((error) => report(`Basis konnte nicht gespeichert werden: ${error.message}`));
