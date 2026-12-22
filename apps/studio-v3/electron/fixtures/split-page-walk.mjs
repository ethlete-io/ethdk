import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sectionRoundFixture } from './section-round.mjs';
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

/** Writes a split start page of seven sections over `product`, with the round `header-round-1` and `header` asked. */
export const writeSplitWalkPage = async (product) => {
  const elements = SECTIONS.flatMap(([id, name, tag]) => [
    [`elements/${id}/${id}.json`, JSON.stringify({ name, page: 'start', tag })],
    [`elements/${id}/${id}.html`, `<p>${name}</p>`],
    [`elements/${id}/${id}.css`, ''],
  ]);
  const round = sectionRoundFixture('header-round-1');
  const files = round.alternatives.flatMap(({ id, section, name, why, recommended }) => {
    const path = `pages/start/header-round-1/${id}`;
    const shared = recommended ? { note: round.note, replies: round.replies } : {};

    return [
      [`${path}.json`, JSON.stringify({ name, why, recommended, ...shared })],
      [`${path}.html`, section.html],
      [`${path}.css`, section.css],
    ];
  });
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
  for (const [path, text] of files) {
    await mkdir(join(product, 'pages/start/header-round-1'), { recursive: true });
    await writeFile(join(product, path), text);
  }
  for (const unused of ['elements/liste', 'components/karte']) await rm(join(product, unused), { recursive: true });
};

/** The section ids of the start page in `page.html` order. */
export const walkSectionIdsOf = async (product) =>
  [...(await readFile(join(product, 'pages/start/page.html'), 'utf8')).matchAll(/data-section="([^"]+)"/gu)].map(
    (match) => match[1],
  );
