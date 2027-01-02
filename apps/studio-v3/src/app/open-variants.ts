// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { MissingPage } from './missing-page';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { OutlineRow } from './page-outline';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { Chat, OpenRound, PageEntry } from './studio-state';

type Row = OutlineRow & { disabled: boolean };

const PREFIX = 'varianten:';

export const variantsValueOf = ({ kind, targetId, number }: Pick<OpenRound, 'kind' | 'targetId' | 'number'>) =>
  `${PREFIX}${JSON.stringify([kind, targetId, number])}`;

export const isVariantsValue = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith(PREFIX);

export const openRoundIn = (rounds: readonly OpenRound[], value: string) =>
  rounds.find((round) => variantsValueOf(round) === value) ?? null;

const labelOf = ({ kind, count }: OpenRound) =>
  kind === 'new'
    ? `${count} ${count === 1 ? 'neuer Abschnitt' : 'neue Abschnitte'}`
    : `${count} ${count === 1 ? 'Variante' : 'Varianten'}`;

const rowOf = (round: OpenRound, name?: string): Row => ({
  value: variantsValueOf(round),
  label: name ? `${name}: ${labelOf(round)}` : labelOf(round),
  disabled: false,
  children: [],
});

/** The open round of the page `pageId` as a whole. */
export const openPageRoundOf = (pages: readonly PageEntry[], pageId: string) =>
  pages.find(({ id }) => id === pageId)?.openRounds?.find(({ kind }) => kind === 'page') ?? null;

/** What a link of the prototype says about a page whose variants wait for a pick. */
export const pageRoundOfferOf = (pages: readonly PageEntry[], pageId: string) => {
  const round = openPageRoundOf(pages, pageId);
  const name = pages.find(({ id }) => id === pageId)?.name;
  if (!round || name === undefined) return null;

  return { pageId, round, name, text: `${name}: ${labelOf(round)} ${round.count === 1 ? 'steht' : 'stehen'} zur Wahl` };
};

/** What the person asked for with the message `messageId`, null when its round was open already; `isOver` once the work on that message is. */
export type AskedPage = MissingPage & { messageId: string | null; isOver?: boolean };

/** Whether nobody works on the message `id` any more, nor will: it is answered, stopped or taken back. */
export const isMessageOver = ({ busy, items }: Pick<Chat, 'busy' | 'items'>, id: string) =>
  !items.some((item) => item.id === id && (busy || (item.kind === 'user' && item.held)));

/** Where it goes on in Studio: at the open round its message opened, before that in the chat; null once it is built or settled. */
export const studioPointerOf = (
  { id, name, messageId, isOver }: AskedPage,
  { pages, openedBy }: Pick<Chat, 'pages' | 'openedBy'>,
) => {
  if (messageId === null) {
    const round = openPageRoundOf(pages, id);

    return round && { name, pageId: id, round };
  }
  if (pages.find((entry) => entry.id === id)?.page) return null;
  for (const opened of openedBy[messageId] ?? []) {
    for (const { id: pageId, openRounds = [] } of pages) {
      if (opened.pageId !== null && opened.pageId !== pageId) continue;
      const round = openRounds.find((one) => variantsValueOf(one) === variantsValueOf(opened));
      if (round) return { name, pageId, round };
    }
  }

  return isOver ? null : { name, pageId: id, round: null };
};

export type StudioPointer = NonNullable<ReturnType<typeof studioPointerOf>>;

export type RoundElsewhere = { pageId: string; round: OpenRound; text: string };

const partNameOf = ({ page }: PageEntry, { kind, targetId }: OpenRound) =>
  (kind === 'component' ? page?.components : kind === 'section' ? page?.sections : undefined)?.find(
    ({ id }) => id === targetId,
  )?.name;

/** The open rounds nobody sees on the page `shownId`, each with the page to open for it. */
export const roundsElsewhereOf = (pages: readonly PageEntry[], shownId: string): RoundElsewhere[] => {
  const components = new Set(
    pages
      .find(({ id }) => id === shownId)
      ?.openRounds?.flatMap(({ kind, targetId }) => (kind === 'component' ? [targetId] : [])),
  );

  return pages
    .filter(({ id }) => id !== shownId)
    .flatMap((entry) =>
      (entry.openRounds ?? []).flatMap((round) => {
        if (round.isShared || (round.kind === 'component' && components.has(round.targetId))) return [];
        if (round.kind === 'component') components.add(round.targetId);
        const part = partNameOf(entry, round);
        const place = part ? `„${part}“ auf „${entry.name}“` : `„${entry.name}“`;

        return [{ pageId: entry.id, round, text: `${place}: ${labelOf(round)}` }];
      }),
    );
};

const withRowIn = <T extends OutlineRow>(
  rows: readonly T[],
  { isPart, row }: { isPart: (row: OutlineRow) => boolean; row: Row },
): T[] | null => {
  for (const [at, part] of rows.entries()) {
    const children = isPart(part) ? [row, ...part.children] : withRowIn(part.children, { isPart, row });
    if (children) return rows.map((row, index) => (index === at ? { ...part, children } : row));
  }

  return null;
};

/** `rows` of „Aufbau“ with a row for each of `rounds` under the part it is for; what is open as a whole, or has no row here, stands first. */
export const withVariantRowsOf = (
  rows: readonly Row[],
  {
    rounds,
    alone,
    nameOf,
    sectionValueOf,
  }: {
    rounds: readonly OpenRound[];
    /** The component opened by itself, whose content `rows` then are. */
    alone: string | null;
    nameOf: (round: OpenRound) => string | undefined;
    sectionValueOf: (id: string) => string;
  },
): Row[] => {
  const first: Row[] = [];
  let tree = [...rows];
  for (const round of rounds) {
    const { kind, targetId } = round;
    if (alone !== null) {
      if (kind === 'component' && targetId === alone) first.push(rowOf(round));
      continue;
    }
    if (kind === 'page' || kind === 'new') {
      first.push(rowOf(round));
      continue;
    }
    const isPart = (row: OutlineRow) =>
      kind === 'section' ? row.value === sectionValueOf(targetId) : row.component === targetId;
    const placed = withRowIn(tree, { isPart, row: rowOf(round) });
    if (placed) tree = placed;
    else first.push(rowOf(round, nameOf(round)));
  }

  return [...first, ...tree];
};
