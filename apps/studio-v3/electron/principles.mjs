import { refusalOf } from './refusal.mjs';

const MAX_PRINCIPLES = 7;

const MAX_CHARS = 200;

/** The person's confirmed principles in a brief (`principles`), only the non-empty strings. */
export const principlesOf = (brief) =>
  (Array.isArray(brief?.principles) ? brief.principles : []).filter(
    (item) => typeof item === 'string' && item.trim() !== '',
  );

/** One principle: one trimmed sentence of at most 200 characters; throws a German message otherwise. */
export const checkedPrincipleOf = (text) => {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Ein Grundsatz braucht einen Text');
  const trimmed = text.trim();
  if (/\n/.test(trimmed) || /[.!?]\s+\S/.test(trimmed)) throw new Error('Ein Grundsatz ist genau ein Satz');
  if (trimmed.length > MAX_CHARS) throw new Error(`Ein Grundsatz hat höchstens ${MAX_CHARS} Zeichen`);

  return trimmed;
};

/** Checks a proposal `{ text, replaces }` against the current list: `replaces` is the 1-based number of the item that goes, and a full list needs one. */
export const checkedProposalOf = (proposal, list) => {
  const text = checkedPrincipleOf(proposal?.text);
  const replaces = proposal?.replaces ?? null;
  if (replaces !== null && (!Number.isInteger(replaces) || replaces < 1 || replaces > list.length)) {
    throw new Error(`"replaces" muss die Nummer eines bestehenden Grundsatzes sein (1 bis ${list.length})`);
  }
  if (replaces === null && list.length >= MAX_PRINCIPLES) {
    throw new Error(
      `Die Grundsätze sind voll (höchstens ${MAX_PRINCIPLES}): frag zuerst, welcher gehen soll, und nenne ihn in "replaces"`,
    );
  }
  if (list.some((item, index) => item === text && index + 1 !== replaces)) {
    throw refusalOf(`Den Grundsatz „${text}“ gibt es schon`);
  }

  return replaces === null ? { text } : { text, replaces };
};

/** The list after a confirmed proposal: the new item at the end, or in place of item `replaces`. */
export const withPrincipleOf = (list, proposal) => {
  if (!proposal?.replaces && list.length >= MAX_PRINCIPLES) {
    throw refusalOf(
      `Der Grundsatz „${checkedPrincipleOf(proposal?.text)}“ ist nicht dabei: Die Grundsätze sind voll (höchstens ${MAX_PRINCIPLES}). Entferne zuerst einen.`,
    );
  }
  const { text, replaces } = checkedProposalOf(proposal, list);

  return replaces ? list.map((item, index) => (index + 1 === replaces ? text : item)) : [...list, text];
};

/** The prompt line of the list, one numbered item each; null for an empty list. */
export const principlesLineOf = (list) =>
  list.length
    ? `Grundsätze der Person (gelten für alles, was du zeichnest): ${list.map((item, index) => `${index + 1}. ${item}`).join(' ')}`
    : null;
