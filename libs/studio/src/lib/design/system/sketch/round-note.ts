const AGENT_NOTE_PATTERNS: [RegExp, string][] = [
  [/\b(?:call|runde|round)\s*#?\d+\b/iu, 'names a call or round number'],
  [/\b(?:abgelehnt|rejected|refused|abgebrochen)\b/iu, 'reports a refusal'],
];

/**
 * Why a round note reads as a message to agents, or `null` when it reads as text for the user. The round note is the
 * column head the user sees, so it says what the round shows.
 */
export const agentNoteProblemOf = (note: string): string | null => {
  const found = AGENT_NOTE_PATTERNS.find(([pattern]) => pattern.test(note));

  return found ? found[1] : null;
};
