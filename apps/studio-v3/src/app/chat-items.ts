export const withoutOpenQuestions = <T extends { kind: string }>(items: readonly T[]) =>
  items.filter((item) => !(item.kind === 'questions' && 'answered' in item && !item.answered));

export const withoutActivityLines = <T extends { kind: string }>(items: readonly T[]) =>
  items.filter((item) => item.kind !== 'thinking');

/** `items` once the agent has the messages `ids`: they wait no more. */
export const withDeliveredLines = <T extends { id: string; waits?: boolean }>(
  items: readonly T[],
  ids: readonly string[],
) => items.map((item) => (item.waits && ids.includes(item.id) ? { ...item, waits: false } : item));

type Line = {
  kind: string;
  id: string;
  text?: string;
  waits?: boolean;
  changeId?: string;
  set?: unknown;
  pictures?: readonly { name: string }[];
};

const pictureNamesOf = ({ pictures = [] }: Line) => pictures.map(({ name }) => name).join('\n');

const isSameLine = (a: Line, b: Line) => {
  if (a.id === b.id) return true;
  if (a.kind !== b.kind || !['user', 'event', 'questions'].includes(a.kind)) return false;

  return (
    a.text === b.text &&
    a.changeId === b.changeId &&
    pictureNamesOf(a) === pictureNamesOf(b) &&
    JSON.stringify(a.set) === JSON.stringify(b.set)
  );
};

/** The chat history, then the lines of `live` it does not hold yet; the window gives a live line an id of its own. */
export const withHistory = <T extends Line>(live: readonly T[], history: readonly T[]) => [
  ...history.map((line) =>
    line.waits && live.some((sent) => isSameLine(line, sent)) ? { ...line, waits: false } : line,
  ),
  ...live.filter((line) => !history.some((known) => isSameLine(known, line))),
];

/** The chat with the event `line` at its end. The change `undoId` named is not known to be the newest any more, so none is offered until the next state of the product names one. */
export const withNoted = <TChat extends { items: readonly Line[]; undoId: string | null }>(
  chat: TChat,
  line: TChat['items'][number],
): TChat => ({ ...chat, items: [...chat.items, line], undoId: null });

/** The chat line of a pick of the option `name` of `what`: "erneut" once `items` hold a pick of it. */
export const pickLineOf = (items: readonly Line[], { what, name }: { what: string; name: string }) => {
  const first = `${what} „${name}“ übernommen.`;
  const isAgain = items.some(({ kind, text }) => kind === 'event' && text === first);

  return isAgain ? `${what} „${name}“ erneut übernommen.` : first;
};
