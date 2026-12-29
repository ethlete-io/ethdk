import { readFileSync } from 'node:fs';
import { adoptOption } from '../adopt.mjs';
import { writeFiles } from './section-pick.mjs';

export const FIRST_LOOKS = JSON.parse(readFileSync(new URL('./first-looks.json', import.meta.url), 'utf8'));

export const firstPageFiles = ({ foundations = FIRST_LOOKS[0], round = 1, id = 'a' } = {}) => {
  const path = `pages/start/layouts-round-${round}/${id}`;

  return {
    [`${path}.json`]: JSON.stringify({ name: `Entwurf ${id}`, why: 'Passt zur Aufgabe.', foundations }),
    [`${path}.html`]: '<main data-section="inhalt"><h1>Start</h1></main>\n',
    [`${path}.css`]: '',
  };
};

export const pickFirstPage = async (folder, options) => {
  await writeFiles(folder, firstPageFiles(options));

  return adoptOption(folder, { step: 'startseite', round: options?.round ?? 1, id: options?.id ?? 'a' });
};
