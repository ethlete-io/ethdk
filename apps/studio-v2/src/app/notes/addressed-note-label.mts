import type { NoteSummary } from '../sketch.types.ts';

export const addressedNoteLabel = (note: NoteSummary): string | null => {
  if (!note.addressed) return null;

  const { openedRound } = note.addressed;
  if (openedRound) {
    const directions = openedRound.directions.join(', ');
    return directions ? `neue Runde ${openedRound.key}: ${directions}` : `neue Runde ${openedRound.key}`;
  }

  return note.direction ? `erledigt, ${note.direction} geändert` : 'erledigt';
};
