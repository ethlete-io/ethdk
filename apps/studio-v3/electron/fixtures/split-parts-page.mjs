import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixture = (name) => fileURLToPath(new URL(`./${name}`, import.meta.url));

/** The files of the start page of `page.json` split into one element per section, by their path in a product. */
const splitFiles = () => {
  const { sections } = JSON.parse(readFileSync(fixture('page.json'), 'utf8'));
  const elements = sections.map(({ id, name, html, css }) => {
    const [, tag, className, inner] = /^<(\w+) class="([\w-]+)">(.*)<\/\1>$/su.exec(html);

    return {
      id,
      place: `<${tag} studio-element-${id} class="${className}" data-section="${id}" data-name="${name}"></${tag}>`,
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

/** Writes into `product` the split start page of `page.json` with the parts of `page-parts.json`: the primary button in hero and newsletter, the card in vorteile, sorten and newsletter. */
export const writeSplitPartsPage = (product) => {
  for (const [path, text] of Object.entries(splitFiles())) {
    mkdirSync(dirname(join(product, path)), { recursive: true });
    writeFileSync(join(product, path), text);
  }
  copyFileSync(fixture('page-parts.json'), join(product, 'parts.json'));
};
