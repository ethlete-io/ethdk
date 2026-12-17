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

/** The folders other chats hold: each one's product or the folder it wrote into. */
export const claimedByOthersOf = (sessions, self) =>
  new Set(sessions.flatMap((other) => (other === self ? [] : [other.productId, other.written])).filter(Boolean));

/** The product a finished turn created: the folder this chat wrote into, if no other chat holds it; a chat without writes creates nothing. */
export function createdProductOf({ products, written, claimedByOthers }) {
  if (!written || claimedByOthers.has(written)) return null;

  return products.find((product) => product.id === written) ?? null;
}

/** The product a finished turn binds: the first folder this chat wrote into that became a product and no other chat holds; a reserved folder that never became one does not block a later one. */
export const boundProductOf = ({ products, writes, claimedByOthers }) =>
  writes.map((written) => createdProductOf({ products, written, claimedByOthers })).find(Boolean) ?? null;

/** The folders other chats reserved by writing into them; a product a later chat opened does not take a reservation away. */
export const reservedByOthersOf = (sessions, self) =>
  new Set(sessions.flatMap((other) => (other === self ? [] : [other.written])).filter(Boolean));

/** The folder a write result reserves for a chat without a product: the first successful result into a folder wins it, a later one of another chat reserves nothing. */
export const reservedWriteOf = ({ wrote, error, session, sessions }) =>
  wrote && !error && !session.productId && !session.written && !reservedByOthersOf(sessions, session).has(wrote)
    ? wrote
    : null;
