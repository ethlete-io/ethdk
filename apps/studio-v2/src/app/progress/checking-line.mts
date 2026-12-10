/** The line a checking sketch shows: which merged parts it is compared against and what happens next. */
export const checkingLineOf = (parts: readonly string[]) =>
  `prüft: ${parts.join(', ')} ${parts.length === 1 ? 'wurde' : 'wurden'} gemergt, Studio vergleicht, der Agent passt an`;
