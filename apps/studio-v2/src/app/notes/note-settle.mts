export type NoteSettle = { state: 'waiting' } | { state: 'saved' } | { state: 'refused'; reason: string };

/** What a note box that sent its note at `sentAfter` does with the latest save result. */
export const settleNote = (
  sentAfter: number | null,
  latest: { id: number; reason: string | null } | null,
): NoteSettle => {
  if (sentAfter === null || !latest || latest.id <= sentAfter) return { state: 'waiting' };

  return latest.reason === null ? { state: 'saved' } : { state: 'refused', reason: latest.reason };
};

/** A saved note empties its box and tells the owner to drop its marked point; a refused one keeps both. */
export const settleEffects = (settled: NoteSettle) => ({
  resetField: settled.state === 'saved',
  releaseOwner: settled.state === 'saved',
});
