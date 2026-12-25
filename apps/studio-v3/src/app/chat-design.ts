import { Chat } from './studio-state';

const TALK = ['items', 'busy', 'begun', 'status', 'round', 'historyRead', 'stateRead', 'picked', 'pastedUrls'] as const;
const talk: ReadonlySet<string> = new Set(TALK);

/** What a chat holds of its product, without the talk about it. */
export type ChatDesign = Omit<Chat, (typeof TALK)[number]>;

/** Whether `a` and `b` hold the same design: an update of the talk keeps every other value as it is. */
export const isSameDesign = (a: ChatDesign | null, b: ChatDesign | null) => {
  if (a === b || !a || !b) return a === b;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)].filter((key) => !talk.has(key)));

  return [...keys].every((key) => Object.is(a[key as keyof ChatDesign], b[key as keyof ChatDesign]));
};
