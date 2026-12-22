import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { writeSplitPage } from './split-page.mjs';

const element = (id, tag, html) => ({
  [`elements/${id}/${id}.json`]: JSON.stringify({ name: id, page: 'start', tag }),
  [`elements/${id}/${id}.html`]: html,
  [`elements/${id}/${id}.css`]: '',
});

/** Writes a split start page of the sections `header` and `footer` over `product`. */
export const writeSplitHeaderPage = async (product) => {
  await writeSplitPage(product, {
    'pages/start/page.html': `<header studio-element-header data-section="header" data-name="Kopf"></header>
<footer studio-element-footer data-section="footer" data-name="Fuss"></footer>`,
    'pages/start/page.css': '',
    'pages/start/page.component.ts': 'export class Seite {}',
    ...element('header', 'header', '<p>Kopf</p>'),
    ...element('footer', 'footer', '<p>Fuss</p>'),
  });
  for (const unused of ['elements/liste', 'components/karte']) await rm(join(product, unused), { recursive: true });
};

/** The files of round `number` of the section `header`: the alternatives `a` (recommended) and `b`. */
export const headerRoundFiles = (number) =>
  Object.fromEntries(
    ['a', 'b'].flatMap((id) => {
      const path = `pages/start/header-round-${number}/${id}`;

      return [
        [`${path}.json`, JSON.stringify({ name: id.toUpperCase(), why: 'Weil.', recommended: id === 'a' })],
        [`${path}.html`, `<p>Runde ${number} ${id}</p>`],
        [`${path}.css`, ':host { display: block; }'],
      ];
    }),
  );

export const writeHeaderRound = async (product, number) => {
  for (const [path, text] of Object.entries(headerRoundFiles(number))) {
    await mkdir(dirname(join(product, path)), { recursive: true });
    await writeFile(join(product, path), text);
  }
};
