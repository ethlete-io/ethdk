export const REPLY_MAX_LENGTH = 60;

/** Parses a round's `replies`: two to four short, distinct answers the person can put into the chat. */
export function repliesOf(value) {
  if (!Array.isArray(value) || value.length < 2 || value.length > 4) {
    throw new Error('"replies" braucht zwei bis vier kurze Antworten');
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

  return replies;
}
