import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { splitSectionsOf } from '../split-page.mjs';
import { splitOf } from '../split-start-page.mjs';
import { grownPageOf, sectionsOf } from './later-section.mjs';
import { namedSplitOf } from './named-split.mjs';

const PAGES = join(dirname(fileURLToPath(import.meta.url)), 'split-pages');
/** `section` has pieces the page repeats, `piece` is one of them. */
export const PICK = { name: 'lagerleitstand', section: 'kennzahlen', piece: 'kennzahl' };
/** Two unlike products. */
export const PICKS = [
  PICK,
  { name: 'tischlerei', section: 'fragen', piece: 'frage' },
];
const WIDE_LOOK = '.neu-marke { display: block; padding: 4px; color: rgb(200 30 30); }';
const NEW_LOOK = `:host { display: block; }
.stufen { display: grid; gap: 12px; padding: 16px; }
.stufe { display: grid; gap: 4px; padding: 12px; border: 2px solid rgb(20 90 160); }
.stufe strong { color: rgb(160 40 20); }
@media (max-width: 767px) { .stufe { padding: 6px; } }`;
const NEW_HTML = `<h2>Ablauf</h2><div class="stufen">${['Anfragen', 'Planen', 'Liefern']
  .map((text, index) => `<article class="stufe"><strong>${text}</strong><p>Schritt ${index + 1}</p></article>`)
  .join('')}</div>`;

export const writeFiles = async (product, files) => {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(product, path)), { recursive: true });
    await writeFile(join(product, path), text);
  }
};

/**
 * Writes the page `name` split over `product`, with an open round after `section`: `like` is built from the pieces of the
 * page, `wide` has one more thing in the first of them, `fresh` is a structure the product does not have. `pages` are the whole page with `like` or `wide` in its place, never split,
 * and `placedBy` is the class there that the page places it by. `named` gives every component and input of the split a name, `names` those by key.
 */
export const writeSectionPick = async (
  product,
  { name, section, piece },
  { pageId = 'start', replaces = false, named = false, names = {} } = {},
) => {
  await cp(join(PAGES, name), product, { recursive: true });
  const base = join(PAGES, name, 'pages/start/layouts-round-1/seite.');
  const read = (ending) => readFile(`${base}${ending}`, 'utf8');
  const page = { html: await read('html'), css: await read('css'), source: await read('component.ts') };
  const split = splitOf(page);
  const { files } = named ? namedSplitOf(split, names) : split;
  const grown = grownPageOf(page, section);
  const own = sectionsOf(grown.html).find((one) => one.name === `${section}-neu`);
  const markup = grown.html.slice(own.from, own.to);
  const html = markup.slice(markup.indexOf('>') + 1, markup.lastIndexOf('</'));
  const css = splitSectionsOf(grown)
    .elements.find(({ id }) => id === `${section}-neu`)
    .css.replaceAll(`:host(.${section})`, ':host');
  const at = html.indexOf('>', html.indexOf(`class="${piece}`)) + 1;
  const wide = `${html.slice(0, at)}<em class="neu-marke">Neu</em>${html.slice(at)}`;
  const id = replaces ? section : 'dazu';
  const dir = `pages/${pageId}/${replaces ? section : 'new-sections'}-round-1`;
  const alternative = (key, text, look, source) => ({
    [`${dir}/${key}.json`]: JSON.stringify({
      name: key,
      why: 'Weil.',
      recommended: key === 'like',
      ...(replaces ? {} : { section: { id, name: 'Dazu', after: section } }),
    }),
    [`${dir}/${key}.html`]: text,
    [`${dir}/${key}.css`]: look,
    ...(source ? { [`${dir}/${key}.component.ts`]: source } : {}),
  });
  await writeFiles(product, {
    ...files,
    ...alternative('like', html, css, page.source),
    ...alternative('wide', wide, `${css}\n${WIDE_LOOK}`, page.source),
    ...alternative('fresh', NEW_HTML, NEW_LOOK),
  });

  const asPage = (text, look) => ({
    ...page,
    html: `${grown.html.slice(0, own.from)}${markup.slice(0, markup.indexOf('>') + 1)}${text}${markup.slice(markup.lastIndexOf('</'))}${grown.html.slice(own.to)}`,
    css: `${page.css}\n${look}`,
  });

  const [placedBy = ''] = / class="[^"]*"/u.exec(markup.slice(0, markup.indexOf('>'))) ?? [];

  return { files, id, dir, placedBy, pages: { like: asPage(html, ''), wide: asPage(wide, WIDE_LOOK) } };
};

/**
 * Writes the split page `name` over `product` with an open round of the component `piece`, which stands inside an element and
 * once in a plain section of the page: `nested` places another component of the product, `silent` lacks the inputs its places
 * pass, `itself` places the component it stands for. `named` as in `writeSectionPick`; the component keeps its folder.
 */
export const writeComponentPick = async (product, one, { named = false } = {}) => {
  const { piece } = one;
  const names = { [`components/${piece}`]: `${piece[0].toUpperCase()}${piece.slice(1)}` };
  const { files, dir: pageRound } = await writeSectionPick(product, one, { named, names });
  await rm(join(product, pageRound), { recursive: true });
  const page = await readFile(join(product, 'pages/start/page.html'), 'utf8');
  const { tag } = JSON.parse(files[`components/${piece}/${piece}.json`]);
  const at = page.lastIndexOf('</section>') + '</section>'.length;
  const plain = `<section data-section="einzeln" data-name="Einzeln"><${tag} studio-component-${piece} text="Allein"></${tag}></section>`;
  const dir = `components/${piece}/${piece}-round-1`;
  const source = files[`components/${piece}/${piece}.component.ts`];
  const alternative = (key, html, ts) => ({
    [`${dir}/${key}.json`]: JSON.stringify({ name: key, why: 'Weil.', recommended: key === 'nested' }),
    [`${dir}/${key}.html`]: html,
    [`${dir}/${key}.css`]: `:host(.${piece}) { display: grid; }\n.neu { color: rgb(20 90 160); }`,
    ...(ts ? { [`${dir}/${key}.component.ts`]: ts } : {}),
  });
  await writeFiles(product, {
    'pages/start/page.html': `${page.slice(0, at)}${plain}${page.slice(at)}`,
    'pages/start/changes.json': '{}',
    'components/marke/marke.json': JSON.stringify({ name: 'Marke', tag: 'span' }),
    'components/marke/marke.html': '<b>Neu</b>',
    'components/marke/marke.split.json': JSON.stringify({
      key: 'span.marke',
      slots: [],
      classes: [],
      elementClasses: [[]],
    }),
    [`components/${piece}/changes.json`]: JSON.stringify({ asked: [piece] }),
    ...alternative('nested', '<p class="neu">{{ text() }}</p><span studio-component-marke></span>', source),
    ...alternative('silent', '<p class="neu">Fest</p>', 'export class Silent { public readonly text = 1; }'),
    ...alternative('itself', `<${tag} studio-component-${piece}></${tag}>`, source),
  });

  return { dir };
};
