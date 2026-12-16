export const REPLY_MAX_LENGTH = 60;

export const REJECT_REPLY = 'Nichts davon';
export const AGENT_REPLIES_MAX = 3;

/** Parses a round's `replies`: one to three short, distinct answers the person can put into the chat; extra ones are dropped. */
export function repliesOf(value) {
  if (!Array.isArray(value) || value.length < 1) {
    throw new Error('"replies" braucht ein bis drei kurze Antworten');
  }

  const replies = value.map((reply, index) => {
    if (typeof reply !== 'string' || reply.trim() === '') throw new Error(`replies[${index}] fehlt`);
    const text = reply.trim();
    if (text.length > REPLY_MAX_LENGTH) {
      throw new Error(`replies[${index}] ist länger als ${REPLY_MAX_LENGTH} Zeichen`);
    }

    return text;
  });
  if (new Set(replies).size !== replies.length) throw new Error('Jede Antwort in "replies" muss anders sein');

  const own = replies.filter((reply) => reply.toLowerCase() !== REJECT_REPLY.toLowerCase());
  if (own.length === 0) throw new Error('"replies" braucht mindestens eine Antwort zur Dimension des Schritts');

  return own.slice(0, AGENT_REPLIES_MAX);
}
