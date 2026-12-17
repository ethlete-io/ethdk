import { isAbsolute, relative, sep } from 'node:path';

/** The product id the agent writes into, from one `tool` event of a chat that has no product yet; null for any other event or path. */
export function writtenProductOf(event, designRoot, known) {
  if (event.type !== 'tool' || (event.name !== 'Write' && event.name !== 'Edit')) return null;
  if (!event.path) return null;
  const inside = relative(designRoot, event.path);
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) return null;
  const [id, ...rest] = inside.split(sep);
  if (!id || !rest.length || known.has(id) || id === 'config.json' || id === 'calls') return null;

  return id;
}

/** The product a finished turn created: the one this chat wrote into, else the first new folder no other chat claimed. */
export function createdProductOf({ products, written, known, claimedByOthers }) {
  if (written) return products.find((product) => product.id === written) ?? null;

  return products.find((product) => !known.has(product.id) && !claimedByOthers.has(product.id)) ?? null;
}
