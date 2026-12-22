import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixture = (name) => fileURLToPath(new URL(`./${name}`, import.meta.url));

/** The files of a split start page with one element per section of `sections`, by their path in a product. */
const splitFiles = (sections) => {
  const elements = sections.map(({ id, name, html, css }) => {
    const [, tag, className, inner] = /^<(\w+)(?: class="([\w-]+)")?>(.*)<\/\1>$/su.exec(html);

    return {
      id,
      place: `<${tag} studio-element-${id}${className ? ` class="${className}"` : ''} data-section="${id}" data-name="${name}"></${tag}>`,
      files: {
        [`elements/${id}/${id}.json`]: JSON.stringify({ name, page: 'start', tag }),
        [`elements/${id}/${id}.html`]: inner,
        [`elements/${id}/${id}.css`]: css.replace(`.${className} `, ':host '),
      },
    };
  });

  return Object.assign(
    {
      'pages/start/page.json': JSON.stringify({ free: true, split: true }),
      'pages/start/page.html': elements.map(({ place }) => place).join('\n'),
      'pages/start/page.css': '',
    },
    ...elements.map(({ files }) => files),
  );
};

/** Writes into `product` a split start page of `sections` (each `{ id, name, html, css }`, `html` one element). */
export const writeSplitSections = (product, sections) => {
  for (const [path, text] of Object.entries(splitFiles(sections))) {
    mkdirSync(dirname(join(product, path)), { recursive: true });
    writeFileSync(join(product, path), text);
  }
};

/** Writes into `product` the split start page of `page.json` with the parts of `page-parts.json`: the primary button in hero and newsletter, the card in vorteile, sorten and newsletter. */
export const writeSplitPartsPage = (product) => {
  writeSplitSections(product, JSON.parse(readFileSync(fixture('page.json'), 'utf8')).sections);
  copyFileSync(fixture('page-parts.json'), join(product, 'parts.json'));
};
