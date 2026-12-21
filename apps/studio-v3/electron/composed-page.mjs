import { JSDOM } from 'jsdom';
import { randomBytes } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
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

/** The folder of a product's components, one `<id>/` per component. */
export const COMPONENTS_DIR = 'components';

/** The prop types a component declares in its json. */
export const PROP_TYPES = new Set(['text', 'asset', 'flag']);

/** The attribute `composedFilesOf` puts on each component root with `mark`: random per run, so markup an agent wrote can never carry it. */
export const USE_MARK = `data-studio-use-${randomBytes(6).toString('hex')}`;

const PAGE_OWNER = null;
const SPLIT_AT_RULES = new Set(['media', 'supports']);
const STATE_PSEUDO = /::?[\w-]+(?:\([^)]*\))?/gu;
const KEPT_PSEUDO =
  /^:(?:not|is|where|has|nth-child|nth-last-child|nth-of-type|nth-last-of-type|first-child|last-child|only-child|first-of-type|last-of-type|only-of-type|root|empty|scope)\b/u;

/** The attribute `composedFilesOf` puts on each element root with `markElements`, like `USE_MARK` for components. */
export const ELEMENT_MARK = `data-studio-element-${randomBytes(6).toString('hex')}`;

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
    for (const element of matched) owners.add(element);
  }
  const [only, ...rest] = new Set([...owners].map(sectionOf));
  if (!rest.length && only) return only;
  const sections = new Set([...owners].map((element) => sectionOf.section?.(element) ?? null));
  const [section] = sections;

  return sections.size === 1 && section ? section : PAGE_OWNER;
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
const onlyOf = (value) => (value === 'phone' || value === 'desktop' ? value : null);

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
    const only = onlyOf(section.getAttribute('data-only'));

    return {
      id,
      name: section.getAttribute('data-name')?.trim() || id,
      ...(only ? { only } : {}),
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

/** The free page a composed page stands for: every `<studio-use part>` of `shell` replaced by its element's html, each component use in it by the component's html with the use's props and the use's content in place of its `<studio-slot></studio-slot>`, uses inside components too, and the css rules of the page, its elements and components put back in `order`. With `mark` every component root carries `data-studio-use="<id>"`. */
export function composedFilesOf(
  { shell, css, order, elements, components = [] },
  { mark = false, markElements = false } = {},
) {
  const byId = new Map(
    elements.map((element) => [
      element.id,
      markElements
        ? element.html.replace(/^(\s*)<([a-z][\w-]*)/u, `$1<$2 ${ELEMENT_MARK}="${element.id}"`)
        : element.html,
    ]),
  );
  const byComponent = new Map(components.map((component) => [component.id, component]));
  const placed = shell.replace(/<studio-use part="([a-z0-9-]+)"><\/studio-use>/gu, (use, id) => byId.get(id) ?? use);
  const placedIds = new Set(usesOf(placed).map(({ part }) => part));
  const queues = new Map([[PAGE_OWNER, rulesOf(css)]]);
  for (const part of [...elements, ...components]) {
    if (placedIds.has(part.id) || shell.includes(useTagOf(part.id))) queues.set(part.id, rulesOf(part.css));
  }
  const ordered = order.flatMap((owner) => {
    const next = queues.get(owner)?.shift();

    return next === undefined ? [] : [next];
  });
  const rest = [...queues.values()].flat();

  return {
    html: expandedUsesOf(placed, (props, content) => {
      const component = byComponent.get(props.part);

      return component ? instanceOf(component, props, mark, content) : null;
    }),
    css: [...ordered, ...rest].join('\n'),
  };
}

const OPEN_USE = String.raw`<studio-use\b((?:[^>"']|"[^"]*"|'[^']*')*)>`;
const CLOSE_USE = '</studio-use>';
const MAX_DEPTH = 8;

const expandedUsesOf = (html, render, depth = 0) => {
  const open = new RegExp(OPEN_USE, 'gu');
  const tags = new RegExp(`${OPEN_USE}|${CLOSE_USE}`, 'gu');
  let out = '';
  let at = 0;
  for (let match = open.exec(html); match; match = open.exec(html)) {
    tags.lastIndex = open.lastIndex;
    let level = 1;
    let close = -1;
    for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
      level += tag[0] === CLOSE_USE ? -1 : 1;
      if (!level) {
        close = tag.index;
        break;
      }
    }
    if (close < 0) break;
    const end = close + CLOSE_USE.length;
    const rendered = render(attributesOf(match[1]), html.slice(open.lastIndex, close));
    out +=
      html.slice(at, match.index) +
      (rendered === null
        ? html.slice(match.index, end)
        : depth < MAX_DEPTH
          ? expandedUsesOf(rendered, render, depth + 1)
          : rendered);
    at = end;
    open.lastIndex = end;
  }

  return out + html.slice(at);
};

const escapedText = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const escapedAttribute = (text) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

/** The attributes of a tag's attribute text, decoded; a valueless attribute reads as `true`. */
export const attributesOf = (text) => {
  const source = `<studio-use ${text}></studio-use>`;
  const dom = new JSDOM(source, { includeNodeLocations: true });
  const tag = dom.window.document.body.firstElementChild;
  const locations = tag && dom.nodeLocation(tag)?.attrs;
  const props = Object.fromEntries(
    [...(tag?.attributes ?? [])].map(({ name, value }) => {
      const location = locations?.[name];
      const bare = location && !/^[\t\n\f\r ]*=/u.test(source.slice(location.startOffset + name.length));

      return [name, value === '' && bare ? true : value];
    }),
  );
  dom.window.close();

  return props;
};

/** The component uses of `html`, each `{ part, props }` with the use's attributes but `part`; a use inside another use's content counts too. */
export const usesOf = (html) =>
  [...String(html).matchAll(new RegExp(OPEN_USE, 'gu'))].map(([, attributes]) => {
    const { part, ...props } = attributesOf(attributes);

    return { part, props };
  });

const shownOf = (value) => value === true || (typeof value === 'string' && value !== '');

const instanceOf = (component, props, mark, content = '') => {
  const source = component.html.trim();
  const valueOf = (name) => (typeof props[name] === 'string' ? props[name] : '');
  const document = new JSDOM(`<body>${source}</body>`, { includeNodeLocations: true });
  const offset = '<body>'.length;
  const hiddenElements = [...document.window.document.querySelectorAll('[studio-if]')].filter(
    (element) => !shownOf(props[element.getAttribute('studio-if')]),
  );
  const hidden = hiddenElements
    .filter((element) => !hiddenElements.some((other) => other !== element && other.contains(element)))
    .map((element) => document.nodeLocation(element))
    .filter(Boolean)
    .sort((a, b) => b.startOffset - a.startOffset);
  let html = source;
  for (const { startOffset, endOffset } of hidden) {
    if (startOffset - offset < 0) continue;
    html = html.slice(0, startOffset - offset) + html.slice(endOffset - offset);
  }
  html = html.replace(/<studio-prop\s+name="([^"]+)"\s*>\s*<\/studio-prop>/gu, (_tag, name) =>
    escapedText(valueOf(name)),
  );
  html = html.replace(/<[a-z][^>]*>/gu, (tag) =>
    tag
      .replace(/\s+studio-if="[^"]*"/gu, '')
      .replace(/studio-src="([^"]*)"/gu, (_src, name) => `src="${escapedAttribute(valueOf(name))}"`)
      .replace(
        /="([^"]*)"/gu,
        (_value, value) =>
          `="${value.replace(/\{([a-zA-Z][\w-]*)\}/gu, (ref, name) => (name in component.props ? escapedAttribute(valueOf(name)) : ref))}"`,
      ),
  );

  html = html.replace(/<studio-slot\s*>\s*<\/studio-slot>/u, () => content);

  return mark ? html.replace(/^<([a-z][\w-]*)/u, `<$1 ${USE_MARK}="${component.id}"`) : html;
};

/** Splits a free page's css among its page, elements and components after a composition: `marked` is the composed html with every component root marked. A rule goes to a component when everything it matches lies in that component's uses, else to the element holding all of it, else stays on the page; `order` lists each rule's owner in the page's order. */
export function partsCssOf({ marked, css }) {
  const { document } = new JSDOM(marked).window;
  const sections = [...document.querySelectorAll('[data-section]')].filter(
    (element) => !element.parentElement?.closest('[data-section]'),
  );
  const sectionIdOf = (element) => {
    const section = sections.find((candidate) => candidate.contains(element));

    return section ? section.getAttribute('data-section').trim() : null;
  };
  const ownerOfElement = (element) => element.closest(`[${USE_MARK}]`)?.getAttribute(USE_MARK) ?? sectionIdOf(element);
  ownerOfElement.section = sectionIdOf;
  const units = unitsOf(css, document, ownerOfElement);
  const owners = [...new Set(units.map((unit) => unit.owner))];

  return {
    css: cssTextOf(units.filter((unit) => unit.owner === PAGE_OWNER)),
    byOwner: new Map(owners.map((owner) => [owner, cssTextOf(units.filter((unit) => unit.owner === owner))])),
    order: units.map((unit) => unit.owner),
  };
}

/** Every component under `root` (a product folder's `components/`), each `{ id, name, props, html, css }`, by id. */
export async function componentsIn(root) {
  const ids = await readdir(root).catch(() => []);
  const read = await Promise.all(
    ids.sort().map(async (id) => {
      const dir = join(root, id);
      const html = await readText(join(dir, `${id}.html`));
      if (html === null) return null;
      const meta = (await readJson(join(dir, `${id}.json`))) ?? {};
      const props = meta.props && typeof meta.props === 'object' && !Array.isArray(meta.props) ? meta.props : {};

      return {
        id,
        name: typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim() : id,
        props,
        html,
        css: (await readText(join(dir, `${id}.css`))) ?? '',
      };
    }),
  );

  return read.filter(Boolean);
}

/** The files of each component under `root`: `[path, text]` pairs for `writeAllAtomic`. */
export const componentEntriesOf = (root, components) =>
  components.flatMap(({ id, name, props, html, css }) => [
    [join(root, id, `${id}.html`), html],
    [join(root, id, `${id}.css`), css],
    [join(root, id, `${id}.json`), `${JSON.stringify({ name, props }, null, 2)}\n`],
  ]);

/** The `page.json` of a composed page; `pending` marks a swap not yet finished (`parts` names the element and component ids it wrote), while the page still reads as the free page kept in `free.html` and `free.css`. */
export const composedPageJsonOf = (order, { pending = false, parts = null } = {}) =>
  `${JSON.stringify(pending ? { composed: true, pending: true, order, parts } : { composed: true, order }, null, 2)}\n`;

/** Every element under `root` (a product folder's `elements/`), each `{ id, name, page, only?, html, css }`, by id. */
export async function elementsIn(root) {
  const ids = await readdir(root).catch(() => []);
  const read = await Promise.all(
    ids.sort().map(async (id) => {
      const dir = join(root, id);
      const html = await readText(join(dir, `${id}.html`));
      if (html === null) return null;
      const meta = (await readJson(join(dir, `${id}.json`))) ?? {};
      const only = onlyOf(meta.only);

      return {
        id,
        name: typeof meta.name === 'string' ? meta.name : id,
        page: typeof meta.page === 'string' ? meta.page : null,
        ...(only ? { only } : {}),
        html,
        css: (await readText(join(dir, `${id}.css`))) ?? '',
      };
    }),
  );

  return read.filter(Boolean);
}

/** The files of each element of a split page under `root`: `[path, text]` pairs for `writeAllAtomic`. */
export const elementEntriesOf = (root, elements, pageId) =>
  elements.flatMap(({ id, name, only, html, css }) => [
    [join(root, id, `${id}.html`), html],
    [join(root, id, `${id}.css`), css],
    [join(root, id, `${id}.json`), `${JSON.stringify({ name, page: pageId, ...(only ? { only } : {}) }, null, 2)}\n`],
  ]);

/** The components of the product `folder`, each with how often the elements use it (also inside another component), the ids of the pages those elements belong to and the ids of the elements. */
export async function componentUsesIn(folder) {
  const components = await componentsIn(join(folder, COMPONENTS_DIR));
  if (!components.length) return [];
  const elements = await elementsIn(join(folder, ELEMENTS_DIR));

  const countIn = (html, id) => usesOf(html).filter(({ part }) => part === id).length;
  const placesOf = (id, seen = new Set([id])) => [
    ...elements.flatMap((element) => Array.from({ length: countIn(element.html, id) }, () => element)),
    ...components
      .filter((holder) => !seen.has(holder.id) && countIn(holder.html, id))
      .flatMap((holder) =>
        placesOf(holder.id, new Set([...seen, holder.id])).flatMap((element) =>
          Array.from({ length: countIn(holder.html, id) }, () => element),
        ),
      ),
  ];

  return components.map(({ id, name }) => {
    const places = placesOf(id);

    return {
      id,
      name,
      uses: places.length,
      pages: [...new Set(places.map(({ page }) => page).filter(Boolean))],
      elements: [...new Set(places.map((element) => element.id))],
    };
  });
}

/** The html and css a page folder's start page renders, with the `pageText` of `page.json` they belong to: a composed page's elements put back together, else its own `page.html` and `page.css`. `html` is null while the page has no markup. */
export async function startPageFilesIn(folder, files) {
  const pagePath = join(folder, files.page);
  for (let attempt = 0; attempt < 5; attempt++) {
    const stamp = await pageStampOf(pagePath);
    const pageText = await readText(pagePath);
    const read = await startPageFilesOf(folder, files, pageText);
    if ((await readText(pagePath)) === pageText && (await pageStampOf(pagePath)) === stamp) {
      return { ...read, pageText };
    }
  }
  throw new Error('Start page metadata kept changing during the read');
}

const pageStampOf = async (path) => {
  const info = await stat(path, { bigint: true }).catch(() => null);

  return info === null ? null : `${info.dev}:${info.ino}:${info.ctimeNs}`;
};

const jsonOf = (text) => {
  try {
    return text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
};

async function startPageFilesOf(folder, files, pageText) {
  const data = jsonOf(pageText);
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
    components: await componentsIn(join(folder, COMPONENTS_DIR)),
  });
}
