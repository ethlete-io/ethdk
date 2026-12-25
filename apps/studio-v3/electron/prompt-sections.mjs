const EVERY = ['# Your job in Ethlete Studio', '## Folders', '## Questions', '## Principles'];
const ROUNDS = ['## Comments', '## Chat in a step', '## A named example'];

/** The sections of `agent-prompt.md` each session reads, by its step (see `sessionStepOf`); `page` is a session that only draws a page, `names` one that only names parts. */
export const SECTIONS_OF_STEP = {
  fragen: [...EVERY, '## Steps', ...ROUNDS, '## Directions', '## Foundations'],
  richtung: [...EVERY, ...ROUNDS, '## Directions', '## Foundations'],
  logo: [...EVERY, ...ROUNDS, '## Logo', '## Foundations'],
  farben: [...EVERY, ...ROUNDS, '## Foundations'],
  schrift: [...EVERY, ...ROUNDS, '## Foundations'],
  abstaende: [...EVERY, ...ROUNDS, '## Foundations'],
  icons: [...EVERY, ...ROUNDS, '## Foundations'],
  startseite: [
    ...EVERY,
    ...ROUNDS,
    '## Pictures for the next design',
    '## Start page',
    '### Page files',
    '### SDK parts',
    '### Changes to the page',
    '## Further pages',
  ],
  page: ['### Page files', '### SDK parts'],
  names: ['# Your job in Ethlete Studio'],
};

const sectionOf = (text, title) => {
  const start = text.indexOf(`${title}\n`);
  if (start < 0) throw new Error(`agent-prompt.md has no section "${title}"`);
  const next = text.slice(start + title.length).search(/^#{1,3} /mu);

  return next < 0 ? text.slice(start) : text.slice(start, start + title.length + next);
};

export const sectionsIn = (text, titles) => titles.map((title) => sectionOf(text, title)).join('\n');

/** The sections a session on `step` does not hold when a message of the step `asked` reaches it. */
export const lentSectionsOf = (step, asked) =>
  (SECTIONS_OF_STEP[asked] ?? []).filter((title) => !SECTIONS_OF_STEP[step]?.includes(title));
