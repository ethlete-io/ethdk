import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { valueOf as fixedOf } from './baustein-inputs.mjs';
import { dataSetsOfClass } from './data-loops.mjs';
import {
  layoutRoundNumberOf,
  roundFileIdOf,
  openWishesOf,
  ownFilesOf,
  pageFilesOf,
  pageIdsOf,
  START_PAGE_ID,
  wishTextsOf,
} from './page.mjs';
import { elementsOn, hasIdAmong } from './pressable-ids.mjs';

const TAG = /<[a-z](?:"[^"]*"|'[^']*'|[^'">])*>/giu;
const COMMENT = /<!--[\s\S]*?-->/gu;

const namesIn = (dir) => (existsSync(dir) ? readdirSync(dir).sort() : []);
const jsonAt = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
};

const pagesIn = (folder) =>
  pageIdsOf(namesIn(join(folder, 'pages'))).filter((id) => existsSync(join(folder, pageFilesOf(id).page)));

const wishesOn = (folder, id, brief) => {
  const open = openWishesOf(brief);
  const met = wishTextsOf((Array.isArray(brief?.wishes) ? brief.wishes : []).map((wish) => wish?.text));
  const dir = join(folder, pageFilesOf(id).dir);
  const named = namesIn(dir)
    .filter((name) => layoutRoundNumberOf(name) !== null)
    .flatMap((round) =>
      namesIn(join(dir, round))
        .filter((name) => roundFileIdOf(name) !== null)
        .map((name) => join(dir, round, name)),
    )
    .flatMap((path) => wishTextsOf(jsonAt(path)?.meets));

  return [...new Set(named)].filter((text) => met.includes(text) && !open.includes(text));
};

/** The name a person reads for the page `id`. */
export const nameOf = (folder, id) =>
  (id === START_PAGE_ID ? 'Startseite' : jsonAt(join(folder, pageFilesOf(id).page))?.name) ?? id;

/** The pages of the product in `folder` a link can lead to, each with its id, its name and the wishes it meets; null when there is none. */
export const pagesLineOf = (folder) => {
  const brief = jsonAt(join(folder, 'start/brief.json'));
  const pages = pagesIn(folder).map((id) => {
    const wishes = wishesOn(folder, id, brief);

    return `${id} („${nameOf(folder, id)}“${wishes.length ? `: ${wishes.join('; ')}` : ''})`;
  });

  return pages.length ? `Seiten: ${pages.join(', ')}.` : null;
};

const valueOf = (tag, name) => {
  const found = new RegExp(`\\s${name}(?:\\s*=\\s*(?:"([^"]*)"|'([^']*)'))?(?=[\\s/>])`, 'iu').exec(tag);

  return found && (found[1] ?? found[2] ?? '').trim();
};

const HEX = /^[\da-f]{3,8}$/iu;
const idsIn = (html) => [...html.matchAll(/\sid=["']([^"']+)["']/gu)].map(([, id]) => id);
const textAt = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '');

const hasOpenLink = ({ html, source }, { pages, ids }) => {
  const leadsNowhere = (href) => href === '' || (href.startsWith('#') && ![...pages, ...ids].includes(href.slice(1)));
  const hasOpenTarget = () =>
    [...source.matchAll(/(["'`])(#[\w-]*)\1/gu)].some(([, , href]) => !HEX.test(href.slice(1)) && leadsNowhere(href));

  return (html.match(TAG) ?? []).some((tag) => {
    if (/\s\[(?:attr\.)?data-page\]/u.test(tag)) return false;
    const page = valueOf(tag, 'data-page');
    if (page !== null) return !pages.includes(page);
    if (!/^<a\s/iu.test(tag)) return false;
    if (/\s\[(?:attr\.)?href\]/u.test(tag)) return hasOpenTarget();

    return leadsNowhere(valueOf(tag, 'href') ?? '');
  });
};

const QUOTED = /(["'`])((?:(?!\1)[^\\\n])*)\1/gu;
const quotedIn = (text) => [...text.matchAll(QUOTED)].map(([, , value]) => value);
const FOREIGN = /^(?:[a-z][a-z\d+.-]*:|\/\/)/iu;

/** The ids of pages that `href` can mean. */
const pagesOfHref = (href) => {
  if (FOREIGN.test(href)) return [];
  const [path, fragment = ''] = href.split('#');

  return [path.split('/').filter(Boolean).at(-1), fragment];
};

/** What page `id` shows of links: whether a place `has` an id there, the `links` to a place with the file of each, and whether it leads to a page. */
const linksOn = (id, read) => {
  const elements = elementsOn(id, read);
  const literalsOf = (path) => {
    const source = read(`${path}.component.ts`);

    const lists = dataSetsOfClass(source).map((set) => read(`data/${set}.json`));
    const kinds = lists.flatMap((text) => /"entries"\s*:\s*"([a-z0-9-]+)"/u.exec(text)?.[1] ?? []);

    return [source, ...lists, ...kinds.map((kind) => read(`data/entries/${kind}.json`))].flatMap(quotedIn);
  };
  const paths = [...new Set(elements.map(({ path }) => path))];
  /** The values attribute `name` can have: `isFixed` when the markup alone says it, null without the attribute. */
  const valuesOf = ({ element, scope }, name) => {
    const written = element.attributes.find((one) => one.name === name);
    if (written) return { values: [written.value.trim()], isFixed: true };
    const bound = element.inputs.find((one) => one.name === name);
    if (!bound) return null;
    const fixed = fixedOf(bound.value, scope);

    return { values: fixed ? [String(fixed.value ?? '')] : [], isFixed: Boolean(fixed) };
  };
  const found = elements.flatMap((one) => {
    const page = valuesOf(one, 'data-page');
    const href = one.element.name === 'a' ? valuesOf(one, 'href') : null;

    return page || href ? [{ path: one.path, page, href }] : [];
  });
  const isLoose = found.some(({ page, href }) => page?.isFixed === false || href?.isFixed === false);
  const said = isLoose
    ? [
        ...paths.flatMap(literalsOf),
        ...paths.flatMap((path) => [...read(`${path}.html`).matchAll(/'([^'\n]*)'/gu)].map(([, value]) => value)),
      ]
    : [];
  const pages = new Set([
    ...found.flatMap(({ page, href }) => [...(page?.values ?? []), ...(href?.values ?? []).flatMap(pagesOfHref)]),
    ...said.flatMap(pagesOfHref),
  ]);
  const links = found
    .filter(({ page, href }) => !page && href)
    .flatMap(({ path, href }) =>
      (href.isFixed ? href.values : literalsOf(path).filter((value) => !HEX.test(value.slice(1))))
        .filter((value) => /^#./u.test(value))
        .map((value) => ({ path, place: value.slice(1) })),
    );

  return { id, has: hasIdAmong(elements), links, leadsTo: (page) => pages.has(page) };
};

const listOf = (title, entries) => (entries.length ? `${title}: ${entries.join(', ')}.` : null);

// The start page's own file is Studio's: the agent changes its sections only.
const START_FILE = ownFilesOf(START_PAGE_ID).html.replace(/\.html$/u, '');

/** The files that hold a link to a place, with each page that shows the link and lacks the place. `known` says whether another page has it. */
const lostPlacesOf = (shown, { pages, known }) => {
  const lost = new Map();
  for (const { id, has, links } of shown)
    for (const { path, place } of links) {
      if (path === START_FILE || pages.includes(place) || has(place) || !known(place)) continue;
      const places = lost.get(path) ?? new Map();
      lost.set(path, places.set(place, (places.get(place) ?? new Set()).add(id)));
    }

  return [...lost].map(([path, places]) => {
    const each = [...places].map(([place, ids]) => `#${place} auf ${[...ids].join(', ')}`);

    return `${path}.html (${each.join('; ')})`;
  });
};

/** The files that hold a link to no page yet or to a place its page lacks, and the pages no other page links to; null when there is none. */
export const openLinksLineOf = (folder) => {
  const pages = pagesIn(folder);
  const paths = [
    ...['elements', 'components'].flatMap((dir) => namesIn(join(folder, dir)).map((id) => `${dir}/${id}/${id}`)),
    ...pages.map((id) => ownFilesOf(id).html.replace(/\.html$/u, '')),
  ];
  const parts = paths.map((path) => ({
    path,
    html: textAt(join(folder, `${path}.html`)).replace(COMMENT, ''),
    source: textAt(join(folder, `${path}.component.ts`)),
  }));
  const ids = parts.flatMap(({ html }) => idsIn(html));
  const files = parts
    .filter(({ path }) => path !== START_FILE)
    .filter((part) => hasOpenLink(part, { pages, ids }))
    .map(({ path }) => `${path}.html`);
  const shown = pages.map((id) => linksOn(id, (path) => textAt(join(folder, path))));
  const known = (place) => ids.includes(place) || shown.some(({ has }) => has(place));
  const unlinked = pages.filter(
    (id) => id !== START_PAGE_ID && !shown.some((page) => page.id !== id && page.leadsTo(id)),
  );
  const lines = [
    listOf('Links ohne Seite', files),
    listOf('Links zu einem Ort, den die Seite nicht hat', lostPlacesOf(shown, { pages, known })),
    listOf(
      'Seiten, zu denen kein Link führt',
      unlinked.map((id) => `${id} („${nameOf(folder, id)}“)`),
    ),
  ].filter(Boolean);

  return lines.length ? lines.join(' ') : null;
};
