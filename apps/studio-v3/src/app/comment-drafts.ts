/** What a draft without a visible pin belongs to, in words. */
export const draftPlaceOf = ({
  optionName,
  round,
  section,
}: {
  optionName: string;
  round: number | null;
  section: string | null;
}) =>
  [`„${optionName}“`, round === null ? '' : `aus Runde ${round}`, section ? `· ${section}` : '']
    .filter(Boolean)
    .join(' ');

/** The chat's send button label: with comment drafts it names how many go along. */
export const sendLabelOf = (drafts: number) =>
  drafts ? `${drafts} ${drafts === 1 ? 'Kommentar' : 'Kommentare'} senden` : 'Senden';
