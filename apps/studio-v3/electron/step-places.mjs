import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isPageId, ownFilesOf } from './page.mjs';
import { COMPONENTS_DIR, ELEMENTS_DIR } from './page-files.mjs';
import { THEMES_FILE } from './product-themes.mjs';
import { nodesOf, visitElements } from './section-contract.mjs';

const DIRS = { element: ELEMENTS_DIR, component: COMPONENTS_DIR };
const PART = /\bstudio-(element|component)-([a-z0-9-]+)/gu;
const THEMED = /--et-(?:surface|tone)-/u;
const PROPERTY = /--[\w-]+/gu;
const DECLARATION = /(--[\w-]+)\s*:\s*([^;{}]*)/gu;

const namesIn = (dir) => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};
const textAt = (path) => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
};

const foundationsIn = (folder) => {
  const root = join(folder, 'foundations');
  const values = new Map();
  for (const dir of namesIn(root))
    for (const file of namesIn(join(root, dir)).filter((name) => name.endsWith('.css')))
      for (const [, name, value] of textAt(join(root, dir, file)).matchAll(DECLARATION))
        values.set(name, `${values.get(name) ?? ''}${value.trim()};`);

  return { values, themes: textAt(join(folder, THEMES_FILE)) };
};

/** The text of `own` with that of every part it places and the value of every foundation it names, each once. Only the `html` of a part places others: its class can name parts it does not place. */
const wholeOf = (own, { partOf, foundations }) => {
  const found = new Map([['', own]]);
  for (const { html = '', more = '' } of found.values()) {
    for (const [name, kind, id] of html.matchAll(PART)) if (!found.has(name)) found.set(name, partOf(kind, id));
    const text = `${html}\n${more}`;
    for (const [name] of text.matchAll(PROPERTY))
      if (!found.has(name) && foundations.values.has(name)) found.set(name, { more: foundations.values.get(name) });
    if (THEMED.test(text) && !found.has(THEMES_FILE)) found.set(THEMES_FILE, { more: foundations.themes });
  }

  return JSON.stringify([...found]);
};

const sectionsOf = (html) => {
  const sections = new Map();
  visitElements(nodesOf(html), ({ attributes, startSourceSpan, endSourceSpan }) => {
    const id = attributes.find(({ name }) => name === 'data-section')?.value.trim();
    if (!id) return;
    const text = html.slice(startSourceSpan.start.offset, (endSourceSpan ?? startSourceSpan).end.offset);
    sections.set(id, `${sections.get(id) ?? ''}${text}`);
  });

  return sections;
};

/** What `placesOfStep` compares: the text of each section and component of the product `folder`, with all it uses. */
export const placeTextsIn = (folder) => {
  const foundations = foundationsIn(folder);
  const read = new Map();
  const partOf = (kind, id) => {
    const base = join(folder, DIRS[kind], id, id);
    if (!read.has(base))
      read.set(base, {
        html: textAt(`${base}.html`),
        more: `${textAt(`${base}.css`)}\n${textAt(`${base}.component.ts`)}`,
      });

    return read.get(base);
  };
  const texts = new Map();
  const add = (place, own) =>
    texts.set(JSON.stringify(place), { place, html: own.html, text: wholeOf(own, { partOf, foundations }) });
  for (const pageId of namesIn(join(folder, 'pages')).filter(isPageId)) {
    const { html, css, source } = ownFilesOf(pageId);
    const ofPage = [css, source].map((path) => textAt(join(folder, path))).join('\n');
    for (const [section, text] of sectionsOf(textAt(join(folder, html))))
      add(
        { pageId, section, component: false, isOnPage: true, written: [] },
        text.includes('studio-element-') ? { html: text } : { html: text, more: ofPage },
      );
  }
  for (const id of namesIn(join(folder, COMPONENTS_DIR)))
    add({ pageId: null, section: id, component: true, written: [] }, partOf('component', id));

  return texts;
};

/** The sections of the page `pageId` a step changed, in their order there; none when it changed a foundation or the whole page. */
export const steppedSectionsOf = (before, after, { pageId, changed }) => {
  if (changed.some((path) => path.startsWith('foundations/'))) return [];
  const isOnPage = ({ place }) => place.isOnPage && place.pageId === pageId;
  const sections = [...after].filter(([, entry]) => isOnPage(entry));
  const { html, css } = ownFilesOf(pageId);
  const preferMarkup = changed.includes(html) && changed.includes(css);
  const markupChanged =
    preferMarkup &&
    [...new Map([...before, ...after])].some(
      ([key, entry]) => isOnPage(entry) && before.get(key)?.html !== after.get(key)?.html,
    );
  const field = markupChanged ? 'html' : 'text';
  const found = sections.filter(([key, entry]) => before.get(key)?.[field] !== entry[field]);

  return found.length === sections.length && found.length > 1 ? [] : found.map(([, { place }]) => place.section);
};

/** The places whose text differs between `before` and `after` (`placeTextsIn`), as `stepped` takes them. */
export const placesOfStep = (before, after) =>
  [...new Map([...before, ...after])]
    .filter(([key]) => before.get(key)?.text !== after.get(key)?.text)
    .map(([, { place }]) => place);
