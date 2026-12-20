import { JSDOM } from 'jsdom';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import postcss from 'postcss';

const readText = (path) => readFile(path, 'utf8').catch(() => null);
const readJson = async (path) => {
  const text = await readText(path);
  try {
    return text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
};

/** The folder of a product's elements, one `<id>/` per element. */
export const ELEMENTS_DIR = 'elements';

const PAGE_OWNER = null;
const SPLIT_AT_RULES = new Set(['media', 'supports']);
const STATE_PSEUDO = /::?[\w-]+(?:\([^)]*\))?/gu;
const KEPT_PSEUDO =
  /^:(?:not|is|where|has|nth-child|nth-last-child|nth-of-type|nth-last-of-type|first-child|last-child|only-child|first-of-type|last-of-type|only-of-type|root|empty|scope)\b/u;

/** The placeholder a composed page's shell holds where element `id` goes. */
export const useTagOf = (id) => `<studio-use part="${id}"></studio-use>`;

const matchableOf = (selector) =>
  selector.replace(STATE_PSEUDO, (pseudo) => (KEPT_PSEUDO.test(pseudo) ? pseudo : '')).trim();

const ownerOf = (selector, document, sectionOf) => {
  const owners = new Set();
  for (const part of postcss.list.comma(selector)) {
    const matchable = matchableOf(part);
    if (!matchable) return PAGE_OWNER;
    let matched;
    try {
      matched = [...document.querySelectorAll(matchable)];
    } catch {
      return PAGE_OWNER;
    }
    for (const element of matched) owners.add(sectionOf(element));
  }
  const [only] = owners;

  return owners.size === 1 && only ? only : PAGE_OWNER;
};

const textOf = (node) => (node.type === 'atrule' && !node.nodes ? `${node.toString()};` : node.toString());

const unitsOf = (css, document, sectionOf) =>
  postcss.parse(css).nodes.flatMap((node) => {
    if (node.type === 'comment') return [];
    if (node.type === 'rule') return [{ owner: ownerOf(node.selector, document, sectionOf), text: node.toString() }];
    if (
      node.type === 'atrule' &&
      SPLIT_AT_RULES.has(node.name) &&
      node.nodes?.every((child) => child.type !== 'atrule')
    ) {
      return node.nodes
        .filter((child) => child.type === 'rule')
        .map((child) => ({
          owner: ownerOf(child.selector, document, sectionOf),
          text: `@${node.name} ${node.params} {\n  ${child.toString()}\n}`,
        }));
    }

    return [{ owner: PAGE_OWNER, text: textOf(node) }];
  });

/** Splits a free page into one element per outermost `data-section`: each element's html is its section's markup byte for byte, a css rule goes to the element whose section holds everything it matches, every other rule stays on the page. `order` lists the owner of each css rule in the page's order (null for the page), so composing keeps the cascade. */
export function elementsOf({ html, css }) {
  const dom = new JSDOM(html, { includeNodeLocations: true });
  const { document } = dom.window;
  const sections = [...document.querySelectorAll('[data-section]')].filter(
    (element) => !element.parentElement?.closest('[data-section]'),
  );
  const idOf = (section) => section.getAttribute('data-section').trim();
  const sectionOf = (element) => {
    const section = sections.find((candidate) => candidate.contains(element));

    return section && idOf(section);
  };
  const units = unitsOf(css, document, sectionOf);
  let shell = '';
  let at = 0;
  const elements = sections.map((section) => {
    const { startOffset, endOffset } = dom.nodeLocation(section);
    const id = idOf(section);
    shell += html.slice(at, startOffset) + useTagOf(id);
    at = endOffset;

    return {
      id,
      name: section.getAttribute('data-name')?.trim() || id,
      html: html.slice(startOffset, endOffset),
      css: cssTextOf(units.filter((unit) => unit.owner === id)),
    };
  });
  shell += html.slice(at);

  return {
    shell,
    css: cssTextOf(units.filter((unit) => unit.owner === PAGE_OWNER)),
    order: units.map((unit) => unit.owner),
    elements,
  };
}

const cssTextOf = (units) => (units.length ? `${units.map((unit) => unit.text).join('\n\n')}\n` : '');

const rulesOf = (css) =>
  postcss
    .parse(css)
    .nodes.filter((node) => node.type !== 'comment')
    .map(textOf);

/** The free page a composed page stands for: every `<studio-use part>` of `shell` replaced by its element's html, and the page's and elements' css rules put back in `order`. */
export function composedFilesOf({ shell, css, order, elements }) {
  const queues = new Map([[PAGE_OWNER, rulesOf(css)]]);
  for (const element of elements) queues.set(element.id, rulesOf(element.css));
  const ordered = order.flatMap((owner) => {
    const next = queues.get(owner)?.shift();

    return next === undefined ? [] : [next];
  });
  const rest = [...queues.values()].flat();
  const byId = new Map(elements.map((element) => [element.id, element.html]));

  return {
    html: shell.replace(/<studio-use part="([a-z0-9-]+)"><\/studio-use>/gu, (use, id) => byId.get(id) ?? use),
    css: [...ordered, ...rest].join('\n'),
  };
}

/** The `page.json` of a composed page; `pending` marks a swap not yet finished, while the page still reads as the free page kept in `free.html` and `free.css`. */
export const composedPageJsonOf = (order, { pending = false } = {}) =>
  `${JSON.stringify(pending ? { composed: true, pending: true, order } : { composed: true, order }, null, 2)}\n`;

/** Every element under `root` (a product folder's `elements/`), each `{ id, name, page, html, css }`, by id. */
export async function elementsIn(root) {
  const ids = await readdir(root).catch(() => []);
  const read = await Promise.all(
    ids.sort().map(async (id) => {
      const dir = join(root, id);
      const html = await readText(join(dir, `${id}.html`));
      if (html === null) return null;
      const meta = (await readJson(join(dir, `${id}.json`))) ?? {};

      return {
        id,
        name: typeof meta.name === 'string' ? meta.name : id,
        page: typeof meta.page === 'string' ? meta.page : null,
        html,
        css: (await readText(join(dir, `${id}.css`))) ?? '',
      };
    }),
  );

  return read.filter(Boolean);
}

/** The files of each element of a split page under `root`: `[path, text]` pairs for `writeAllAtomic`. */
export const elementEntriesOf = (root, elements, pageId) =>
  elements.flatMap(({ id, name, html, css }) => [
    [join(root, id, `${id}.html`), html],
    [join(root, id, `${id}.css`), css],
    [join(root, id, `${id}.json`), `${JSON.stringify({ name, page: pageId }, null, 2)}\n`],
  ]);

/** The html and css a page folder's start page renders: a composed page's elements put back together, else its own `page.html` and `page.css`. `html` is null while the page has no markup. */
export async function startPageFilesIn(folder, files) {
  const data = await readJson(join(folder, files.page));
  const html = await readText(join(folder, files.html));
  const css = (await readText(join(folder, files.css))) ?? '';
  if (data?.composed !== true || html === null) return { html, css };
  if (data.pending === true) {
    return {
      html: await readText(join(folder, files.dir, 'free.html')),
      css: (await readText(join(folder, files.dir, 'free.css'))) ?? '',
    };
  }

  return composedFilesOf({
    shell: html,
    css,
    order: Array.isArray(data.order) ? data.order : [],
    elements: await elementsIn(join(folder, ELEMENTS_DIR)),
  });
}
