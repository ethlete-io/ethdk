import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sectionRoundFilesOf, sectionRoundFixture } from './section-round.mjs';
import { writeSplitPage } from './split-page.mjs';

const SECTIONS = [
  ['header', 'Kopf', 'header'],
  ['hero', 'Bühne', 'section'],
  ['vorteile', 'Vorteile', 'section'],
  ['sorten', 'Produkte', 'section'],
  ['fragen', 'Fragen', 'section'],
  ['newsletter', 'Newsletter', 'section'],
  ['footer', 'Fuß', 'footer'],
];

/** The files (`[{ id, text, html, css }]`) a split page holds for a round object as `sectionRoundFixture` returns it. */
export const splitRoundFilesOf = (round) =>
  sectionRoundFilesOf(round).map(({ id, text }) => {
    const { section, ...alternative } = JSON.parse(text);
    const { html, css, ...body } = section;

    return { id, text: JSON.stringify({ ...alternative, section: body }), html, css };
  });

/** Writes a round object as the split files of the start page's round folder `name`. */
export const writeSplitWalkRound = async (product, name, round) => {
  const folder = join(product, 'pages/start', name);
  await mkdir(folder, { recursive: true });
  for (const { id, text, html, css } of splitRoundFilesOf(round)) {
    await writeFile(join(folder, `${id}.json`), text);
    await writeFile(join(folder, `${id}.html`), html);
    await writeFile(join(folder, `${id}.css`), css);
  }
};

/** Writes a split start page of seven sections over `product`, with the round `header-round-1` and `header` asked. */
export const writeSplitWalkPage = async (product) => {
  const elements = SECTIONS.flatMap(([id, name, tag]) => [
    [`elements/${id}/${id}.json`, JSON.stringify({ name, page: 'start', tag })],
    [`elements/${id}/${id}.html`, `<p>${name}</p>`],
    [`elements/${id}/${id}.css`, ''],
  ]);
  await writeSplitPage(product, {
    'pages/start/page.html': SECTIONS.map(
      ([id, name, tag]) => `<${tag} studio-element-${id} data-section="${id}" data-name="${name}"></${tag}>`,
    ).join('\n'),
    'pages/start/page.css': '',
    'pages/start/page.component.ts': 'export class Seite {}',
    'pages/start/changes.json': JSON.stringify({ asked: ['header'] }),
    'parts.json': await readFile(new URL('./page-parts.json', import.meta.url), 'utf8'),
    ...Object.fromEntries(elements),
  });
  await writeSplitWalkRound(product, 'header-round-1', sectionRoundFixture('header-round-1'));
  for (const unused of ['elements/liste', 'components/karte']) await rm(join(product, unused), { recursive: true });
};

/** The section ids of the start page in `page.html` order. */
export const walkSectionIdsOf = async (product) =>
  [...(await readFile(join(product, 'pages/start/page.html'), 'utf8')).matchAll(/data-section="([^"]+)"/gu)].map(
    (match) => match[1],
  );
