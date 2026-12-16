/** The chat's send button label: with comment drafts it names how many go along. */
export const sendLabelOf = (drafts: number) =>
  drafts ? `${drafts} ${drafts === 1 ? 'Kommentar' : 'Kommentare'} senden` : 'Senden';
