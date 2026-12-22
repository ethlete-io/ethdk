import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sectionRoundFilesOf } from './section-round.mjs';

const fixture = (name) => fileURLToPath(new URL(`./${name}`, import.meta.url));

const closed = (html) => html.replace(/<studio-field [^>]*>(?!<\/studio-field>)/gu, '$&</studio-field>');

/** The files of a split page with one element per section of `sections`, by their path in a product. */
const splitFiles = (sections, { page, name: pageName }) => {
  const elements = sections.map(({ id, name, html, css }) => {
    const [, tag, className, inner] = /^<(\w+)(?: class="([\w-]+)")?>(.*)<\/\1>$/su.exec(html);

    return {
      id,
      place: `<${tag} studio-element-${id}${className ? ` class="${className}"` : ''} data-section="${id}" data-name="${name}"></${tag}>`,
      files: {
        [`elements/${id}/${id}.json`]: JSON.stringify({ name, page, tag }),
        [`elements/${id}/${id}.html`]: closed(inner),
        [`elements/${id}/${id}.css`]: css.replace(`.${className} `, ':host '),
      },
    };
  });

  return Object.assign(
    {
      [`pages/${page}/page.json`]: JSON.stringify({ free: true, split: true, name: pageName }),
      [`pages/${page}/${page === 'start' ? 'page' : 'content'}.html`]: elements.map(({ place }) => place).join('\n'),
      [`pages/${page}/${page === 'start' ? 'page' : 'content'}.css`]: '',
    },
    ...elements.map(({ files }) => files),
  );
};

/** Writes into `product` a split page of `sections` (each `{ id, name, html, css }`, `html` one element): the start page, else the content of the further page `page` called `name`. */
export const writeSplitSections = (product, sections, { page = 'start', name } = {}) => {
  for (const [path, text] of Object.entries(splitFiles(sections, { page, name }))) {
    mkdirSync(dirname(join(product, path)), { recursive: true });
    writeFileSync(join(product, path), text);
  }
};

/** Writes into `product` the split start page of `page.json` with the parts of `page-parts.json`: the primary button in hero and newsletter, the card in vorteile, sorten and newsletter. */
export const writeSplitPartsPage = (product) => {
  writeSplitSections(product, JSON.parse(readFileSync(fixture('page.json'), 'utf8')).sections);
  copyFileSync(fixture('page-parts.json'), join(product, 'parts.json'));
};

/** Writes a round object as `sectionRoundFixture` returns it as a split page takes it: each alternative's markup and css beside its json. */
export const writeSplitSectionRound = (to, round) => {
  mkdirSync(to, { recursive: true });
  for (const { id, text } of sectionRoundFilesOf(round)) {
    const { section, ...alternative } = JSON.parse(text);
    const [, className, inner] = /^<\w+ class="([\w-]+)">(.*)<\/\w+>$/su.exec(section.html);
    writeFileSync(join(to, `${id}.html`), closed(inner));
    writeFileSync(join(to, `${id}.css`), section.css.replace(`.${className} `, ':host '));
    writeFileSync(join(to, `${id}.json`), JSON.stringify({ ...alternative, section: { name: section.name } }));
  }
};
