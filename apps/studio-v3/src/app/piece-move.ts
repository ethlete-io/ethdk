// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { PieceDrop } from './canvas-messages';

export type PieceMove = Omit<PieceDrop, 'type' | 'id' | 'frameId'> & {
  pageId: string | null;
  answered: (answer: { isWritten: boolean; place?: string }) => void;
};

export const orderWishOf = ({
  move: { pieces, names, from, to },
  reason,
}: {
  move: Pick<PieceMove, 'pieces' | 'names' | 'from' | 'to'>;
  reason: string;
}) => {
  const order = pieces.map((_, index) => index).filter((index) => index !== from);
  order.splice(to, 0, from);
  const called = names[from] ? `„${names[from]}“` : 'das markierte Stück';
  const lineOf = (index: number, at: number) =>
    `${at + 1}. ${[names[index] && `„${names[index]}“`, pieces[index] && `(${pieces[index]})`].filter(Boolean).join(' ') || `bisher Platz ${index + 1}`}`;

  return {
    text: `Setze ${called} an Platz ${to + 1} von ${pieces.length}.`,
    lead: `${reason}\nDie neue Reihenfolge, mit Datei und Stelle vor der Änderung:\n${order.map(lineOf).join('\n')}`,
  };
};
