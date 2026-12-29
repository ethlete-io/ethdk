// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { FixedOrder, OrderPlaces, PieceDrop } from './canvas-messages';

export type PieceMove = Omit<PieceDrop, 'type' | 'id' | 'frameId'> & {
  pageId: string | null;
  /** The drawing the piece was pulled in, of a part that stands open alone. */
  drawing: string | null;
  answered: (answer: { isWritten: boolean; place?: string; fixed?: FixedOrder; places?: OrderPlaces }) => void;
};

export const orderWishOf = ({
  move: { pieces, names, from, to, space = null },
  reason,
}: {
  move: Pick<PieceMove, 'pieces' | 'names' | 'from' | 'to'> & Partial<Pick<PieceMove, 'space'>>;
  reason: string;
}) => {
  const order = pieces.map((_, index) => index).filter((index) => index !== from);
  order.splice(to, 0, from);
  const called = names[from] ? `„${names[from]}“` : 'das markierte Stück';
  const lineOf = (index: number, at: number) =>
    `${at + 1}. ${[names[index] && `„${names[index]}“`, pieces[index] && `(${pieces[index]})`].filter(Boolean).join(' ') || `bisher Platz ${index + 1}`}`;

  const slotOf = (slot: number) =>
    slot === 0
      ? 'vor dem ersten Stück'
      : slot === pieces.length
        ? 'nach dem letzten Stück'
        : `zwischen Platz ${slot} und ${slot + 1}`;
  const spaceLine = space?.open.length
    ? `\nDer freie Platz der Reihe steht danach ${space.open.map(slotOf).join(' und ')}.`
    : '';

  return {
    text: `Setze ${called} an Platz ${to + 1} von ${pieces.length}.`,
    lead: `${reason}\nDie neue Reihenfolge, mit Datei und Stelle vor der Änderung:\n${order.map(lineOf).join('\n')}${spaceLine}`,
  };
};

const listed = new Intl.ListFormat('de');

export const orderPlacesText = ({ sections, pages }: OrderPlaces) => {
  const quoted = (names: string[]) => listed.format(names.map((name) => `„${name}“`));
  const parts = [sections.length && `in ${quoted(sections)}`, pages.length && `auf ${quoted(pages)}`];

  return `Die neue Reihenfolge gilt auch ${parts.filter(Boolean).join(' und ')}.`;
};
