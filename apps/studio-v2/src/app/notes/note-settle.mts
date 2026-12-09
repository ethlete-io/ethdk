export type NoteSettle = { state: 'waiting' } | { state: 'saved' } | { state: 'refused'; reason: string };

/** What a note box that sent its note at `sentAfter` does with the latest save result. */
export const settleNote = (
  sentAfter: number | null,
  latest: { id: number; reason: string | null } | null,
): NoteSettle => {
  if (sentAfter === null || !latest || latest.id <= sentAfter) return { state: 'waiting' };

  return latest.reason === null ? { state: 'saved' } : { state: 'refused', reason: latest.reason };
};
