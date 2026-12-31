import {
  Call,
  parseTemplate,
  PropertyRead,
  TmplAstBoundText,
  TmplAstElement,
  TmplAstForLoopBlock,
  TmplAstTemplate,
  TmplAstText,
} from '@angular/compiler';
import { JSDOM } from 'jsdom';
import { isDroppedTag, keptAttributesOf, studioNodeOf } from '../src/app/free-section.ts';
import { freeSectionsOf, outermostSectionsOf } from '../src/canvas/free-page-frame.ts';
import { onceByContent } from './by-content.mjs';
import { bringsLook, lookInRoundOf, lookOf, missingLookOf } from './page-look.mjs';
import { repliesOf } from './replies.mjs';
import { sdkRowsOf } from './sdk-hosts.mjs';

export const PAGE_FILE = 'pages/start/page.json';

const isText = (value) => typeof value === 'string' && value.trim() !== '';

const BOUND_INPUTS = new Set(['asset', 'label']);

const attributesOf = (element) =>
  keptAttributesOf([
    ...element.attributes.map(({ name, value }) => [name, value]),
    ...[...element.inputs, ...element.outputs].map(({ name, sourceSpan, valueSpan }) => [
      BOUND_INPUTS.has(name) && element.name === 'studio-media' ? `[${name}]` : sourceSpan.toString().split('=')[0],
      (valueSpan?.toString() ?? '').replace(/^\s*\{\{([^{}]*)\}\}\s*$/u, '$1'),
    ]),
  ]);

const blockNodesOf = (node) =>
  [...(node.branches ?? node.groups ?? node.children ?? []), node.empty].flatMap((child) =>
    child ? pageNodesOf(child) : [],
  );

/** A loop over `rows` (`expression.ast`), `children` one row of it. */
const loopNodeOf = ({ ast }, item, children) => {
  const read = ast instanceof Call ? ast.receiver : ast;

  return { kind: 'loop', member: read instanceof PropertyRead ? read.name : '', item, children };
};

const pageNodesOf = (node) => {
  if (node instanceof TmplAstText) return [{ kind: 'text', text: node.value }];
  if (node instanceof TmplAstBoundText) return [{ kind: 'text', text: node.sourceSpan.toString() }];
  if (node instanceof TmplAstForLoopBlock) {
    const children = node.children.flatMap((child) => pageNodesOf(child));

    return [loopNodeOf(node.expression, node.item.name, children), ...(node.empty ? pageNodesOf(node.empty) : [])];
  }
  const sdkRows = node instanceof TmplAstTemplate ? sdkRowsOf(node) : null;
  if (sdkRows) return [loopNodeOf(sdkRows.rows, sdkRows.items[0] ?? '', blockNodesOf(node))];
  const name = node instanceof TmplAstElement ? node.name : node instanceof TmplAstTemplate ? node.tagName : null;
  if (name === null || (node instanceof TmplAstTemplate && name !== 'ng-template')) return blockNodesOf(node);
  const [, namespace = null, tag] = /^(?::(svg|math):)?(.+)$/u.exec(name) ?? [null, null, name];
  if (isDroppedTag(tag) || tag === 'head') return [];
  const children = blockNodesOf(node);
  if (tag === 'html' || tag === 'body') return children;
  const attributes = attributesOf(node);
  if (!tag.startsWith('studio-')) return [{ kind: 'raw', tag, namespace, attributes, children }];
  try {
    return [studioNodeOf({ name: tag, attributes: new Map(attributes), children })];
  } catch {
    return children;
  }
};

/** The nodes of a free page's html, read from its Angular template: control flow is no text, a `@for` or an SDK row template is a node of its own. A `studio-*` element Studio cannot show is skipped, its children stay. */
export const freePageTreeOf = (html) =>
  parseTemplate(html, 'page.html', {
    preserveWhitespaces: true,
    alwaysAttemptToParseHtmlToR3Ast: true,
  }).nodes.flatMap(pageNodesOf);

export const START_PAGE_ID = 'start';

const START_PAGE_NAME = 'Startseite';

/** The refusal of a step that needs the start page split into its sections. */
export const NOT_SPLIT_REFUSAL = 'Die Startseite ist noch nicht in Abschnitte aufgeteilt';

const PAGE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

const BOUND_SECTION_ATTRIBUTES = new Set(['[attr.data-section]', 'bind-attr.data-section']);

const bindsSectionIdIn = (source) =>
  [...source.querySelectorAll('*')].some((element) =>
    element.getAttributeNames().some((name) => BOUND_SECTION_ATTRIBUTES.has(name)),
  );

const freeSectionsIn = onceByContent((html) => {
  const source = new JSDOM(html).window.document;
  const read = freeSectionsOf(source);
  if (read.error && !(outermostSectionsOf(source).length === 0 && bindsSectionIdIn(source))) {
    throw new Error(read.error);
  }

  return read.sections;
});

/** A free page from its two files, kept as written: `free` holds the html and css, `sections` the outermost elements with `data-section` in document order (each `{ id, name }`, the name from `data-name`, else the id, plus `only` when the section declares `data-only`). Throws when the html is missing, has no section (unless its template binds a section id, which only the render can see), an invalid or repeated section id, or a `data-only` other than `phone` or `desktop`. */
export function freePageOf({ html, css = '' }) {
  if (typeof html !== 'string') throw new Error('Die HTML-Datei fehlt');
  if (!html.trim()) throw new Error('Die HTML-Datei ist leer');

  return {
    name: START_PAGE_NAME,
    free: { html, css: typeof css === 'string' ? css : '' },
    sections: freeSectionsIn(html).map((section) => ({ ...section })),
    replies: [],
  };
}

/** The names of the nodes a free page declares for one device, `{ phone, desktop }`: each `data-only` node by its `data-name`, else its tag and first class. */
export const onlyNodesOf = (html) => {
  const only = { phone: [], desktop: [] };
  for (const element of new JSDOM(html).window.document.querySelectorAll('[data-only]')) {
    const device = element.getAttribute('data-only');
    const name =
      element.getAttribute('data-name')?.trim() || [element.localName, element.classList[0]].filter(Boolean).join('.');
    if (device in only) only[device].push(name);
  }

  return only;
};

/** Whether `id` can name a page folder under `pages/`. */
export const isPageId = (id) => typeof id === 'string' && PAGE_ID.test(id);

/** The files of page `id` relative to the product folder: its folder, `page.json` and `changes.json`. */
export const pageFilesOf = (id) => {
  if (!isPageId(id)) throw new Error(`"${id}" ist keine Seiten-id`);
  const dir = `pages/${id}`;

  return {
    dir,
    page: `${dir}/page.json`,
    html: `${dir}/page.html`,
    css: `${dir}/page.css`,
    changes: `${dir}/changes.json`,
  };
};

/** The files `{ html, css, source, drawings }` that hold the own sections of page `id` of a split product: a further page keeps them in `content.*`, its `page.*` is generated. */
export const ownFilesOf = (id) => {
  const { dir } = pageFilesOf(id);
  const name = id === START_PAGE_ID ? 'page' : 'content';

  return {
    html: `${dir}/${name}.html`,
    css: `${dir}/${name}.css`,
    source: `${dir}/${name}.component.ts`,
    drawings: `${dir}/${name}.drawings.html`,
  };
};

const TRANSLITERATED = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

/** The page id for a page name such as „Über uns“: lowercase letters, digits and dashes. */
export const pageIdOf = (name) =>
  String(name)
    .toLowerCase()
    .replace(/[äöüß]/gu, (letter) => TRANSLITERATED[letter])
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');

/** What the person still wants to do in the product, in their words: the `wishes` (`{ text, met }`) of `start/brief.json` that are not met. */
export const openWishesOf = (brief) => {
  const wishes = Array.isArray(brief?.wishes) ? brief.wishes : [];
  const open = wishes.filter((wish) => typeof wish?.text === 'string' && wish.text.trim() && wish.met !== true);

  return [...new Set(open.map(({ text }) => text.trim()))];
};

/** The wishes a variant names in its `meets`; what is no text does not count. */
export const wishTextsOf = (meets) =>
  (Array.isArray(meets) ? meets : [])
    .filter((text) => typeof text === 'string' && text.trim())
    .map((text) => text.trim());

/** The `brief` once the wishes that a picked variant names in its `meets` are met; null when that changes nothing. */
export const briefMeeting = (brief, meets) => {
  const met = new Set(wishTextsOf(meets));
  const open = new Set(openWishesOf(brief).filter((text) => met.has(text)));
  if (!open.size) return null;

  return {
    ...brief,
    wishes: brief.wishes.map((wish) =>
      typeof wish?.text === 'string' && open.has(wish.text.trim()) ? { ...wish, met: true } : wish,
    ),
  };
};

/** The page ids among the folder names under `pages/`: the start page first, every other one by id. */
export const pageIdsOf = (names) => {
  const ids = [...new Set(names.filter(isPageId))];

  return [
    ...ids.filter((id) => id === START_PAGE_ID),
    ...ids.filter((id) => id !== START_PAGE_ID).sort((a, b) => a.localeCompare(b, 'de')),
  ];
};

/** The page to show among `pages` (each `{ id }`): `requested` when it exists, else the first page. */
export const shownPageIdOf = (pages, requested = null) =>
  pages.find((page) => page.id === requested)?.id ?? pages[0]?.id ?? null;

/** The page to show after the pages changed: the first page missing from `known` (the ids listed before, null when there was no list), else as `shownPageIdOf`. */
export const nextShownPageIdOf = (pages, requested = null, known = null) =>
  (known ? pages.find((page) => !known.includes(page.id))?.id : null) ?? shownPageIdOf(pages, requested);

const PAGE_FILE_PATH = /^pages\/([a-z0-9]+(?:-[a-z0-9]+)*)\/page\.json$/u;

/** The page id of a `pages/<id>/page.json` path relative to the product folder, else null. */
export const pageIdOfFile = (file) => PAGE_FILE_PATH.exec(String(file))?.[1] ?? null;

/** A page from its `page.json`, which must say `{ "free": true }`, and its `html` and `css`; one with `"split": true` is marked `split`. A page other than the start page is always split and names itself in `"name"`. */
export function pageOf(text, { id = START_PAGE_ID, html, css } = {}) {
  const data = JSON.parse(text);
  if (data?.free !== true) throw new Error('"free" fehlt: Studio liest eine Seite nur aus HTML und CSS');
  const isSplit = data.split === true;
  if (id === START_PAGE_ID) return { ...freePageOf({ html, css }), ...(isSplit ? { split: true } : {}) };
  if (!isSplit) throw new Error('Nur die Startseite ist eine freie Seite');
  if (!isText(data.name)) throw new Error('Die Seite braucht "name"');

  return { ...freePageOf({ html, css }), name: data.name.trim(), split: true };
}

/** The key of `settledAt` a round settles under: the section id, or `new:<id>` for a new-section round, which counts its rounds apart. */
export const settleKeyOf = (section, after = false) => (after ? `new:${section}` : section);

export const PAGE_DIR = 'pages/start';

/** What a section round changes: `component`, `new` (a section after `section`) or `section`. `round.section` alone does not tell them apart, since a component can have the id of a section. */
export const roundKindOf = ({ component = false, after = false }) =>
  component ? 'component' : after ? 'new' : 'section';

/** True for the round `number` of `section` among `sectionRounds`, of the same kind as `target`. */
export const isRoundOf = (round, target) =>
  round.section === target.section && round.number === target.number && roundKindOf(round) === roundKindOf(target);

/** The folder of the rounds of component `id` and the file that holds which of them are settled and asked for. */
export const componentRoundsOf = (id) => ({ dir: `components/${id}`, changes: `components/${id}/changes.json` });

/** The `settledAt` map of `changes.json` (section id to the newest round already settled by an adoption: that round and every older one is hidden); anything else is ignored. */
export const settledAtOf = (stored) =>
  Object.fromEntries(
    Object.entries(
      stored && typeof stored === 'object' && stored.settledAt && typeof stored.settledAt === 'object'
        ? stored.settledAt
        : {},
    ).filter(([, number]) => Number.isInteger(number)),
  );

/** The `taken` map of `changes.json` (section or component id to the numbers of its direct rounds Studio took over or refused, each settled without the older ones); anything else is ignored. */
export const takenOf = (stored) =>
  Object.fromEntries(
    Object.entries(stored?.taken && typeof stored.taken === 'object' ? stored.taken : {}).filter(([, numbers]) =>
      Array.isArray(numbers),
    ),
  );

/** Whether the `changes.json` content `stored` calls the round `number` of `section` settled. */
export const isSettledIn = (stored, { section, number, after = false }) => {
  const key = settleKeyOf(section, after);

  return number <= (settledAtOf(stored)[key] ?? 0) || (takenOf(stored)[key] ?? []).includes(number);
};

/** The `asked` list of `changes.json` (ids of the components the person named and that have no adoption since); anything else is ignored. */
export const askedOf = (stored) =>
  Array.isArray(stored?.asked) ? [...new Set(stored.asked.filter((id) => typeof id === 'string' && id))] : [];

/** What a round of new sections is a round of: `pages/<page>/new-sections-round-<N>/`; each proposal names its own section and the one it follows. */
export const NEW_SECTIONS = 'new-sections';

const SECTION_ROUND_DIR = /^([a-z0-9-]+)-round-([1-9]\d*)$/u;

/** The section id and round number of a section round folder such as `vorteile-round-2`, else null; `layouts-round-N` is a layout round. */
export const sectionRoundDirOf = (dir) => {
  const match = SECTION_ROUND_DIR.exec(dir);

  const number = match ? Number(match[2]) : null;

  return match && match[1] !== 'layouts' && match[1] !== NEW_SECTIONS && Number.isSafeInteger(number)
    ? { section: match[1], number }
    : null;
};

const NEW_SECTION_ROUND_DIR = /^(new-sections)-round-([1-9]\d*)$/u;

/** `NEW_SECTIONS` and the round number of a folder such as `new-sections-round-1`, else null. */
export const newSectionRoundDirOf = (dir) => {
  const match = NEW_SECTION_ROUND_DIR.exec(dir);

  const number = match ? Number(match[2]) : null;

  return match && Number.isSafeInteger(number) ? { section: match[1], number } : null;
};

/** True for the files (`[{ text }]`) of a round whose one result Studio takes over by itself; read from the raw text, so a broken file counts too. */
export const isDirectRound = (files) => files.some(({ text }) => /"direct"\s*:\s*true/u.test(text ?? ''));

/** The section of `ids` a new one stands after: `after` itself, or the one that stood before it when it was left out (`gone`: id to the id before it, null at the start of the page); undefined when the page never held it. */
export const followedOf = (after, { ids, gone }) => {
  const seen = new Set();
  let id = after;
  while (id !== null && !ids.includes(id)) {
    if (seen.has(id) || !Object.hasOwn(gone, id)) return undefined;
    seen.add(id);
    id = gone[id];
  }

  return id;
};

/** The id of the section a proposal of a round of new sections (its `.json` text) brings, or null. */
export const ownSectionIdOf = (text) => {
  try {
    const id = JSON.parse(text)?.section?.id;

    return typeof id === 'string' ? id.trim() : null;
  } catch {
    return null;
  }
};

/** True when the proposal with the `.json` text `text` of new-section round `number` was picked or replaced by a later one. */
export const isSettledProposal = (settledAt, { number, text }) =>
  number <= (settledAt[settleKeyOf(ownSectionIdOf(text) ?? '', true)] ?? 0);

/** True when the `.json` text of a direct change says where its section stands (`after`) or that it goes (`drop`): it has no html. */
export const isPlaceChange = (text) => {
  try {
    const stored = JSON.parse(text);

    return stored?.direct === true && (stored.after !== undefined || stored.drop === true);
  } catch {
    return false;
  }
};

const placeOf = ({ after, drop, only }, { html, component }) => {
  if (component) throw new Error('"after" und "drop" gibt es nur für einen Abschnitt, nicht für eine Komponente');
  if (html?.trim()) {
    throw new Error(
      'Mit "after" oder "drop" hat die Änderung kein HTML: was sich im Abschnitt ändert, ist eine eigene Runde',
    );
  }
  if (only !== undefined) throw new Error('"after" und "drop" gelten für jede Breite, ohne "only"');
  if (drop === true && after !== undefined) throw new Error('Entweder "after" oder "drop", nicht beides');
  if (drop !== true && after !== null && !isText(after)) {
    throw new Error('"after" ist die "id" des Abschnitts davor, oder null für den Anfang');
  }

  return drop === true ? { drop: true } : { after: after?.trim() ?? null };
};

/** The `gone` map of `changes.json`; anything else is ignored. */
export const goneOf = (stored) => (stored?.gone && typeof stored.gone === 'object' ? stored.gone : {});

const alternativeOf = ({ id, text, html, css }, { isNew = false, component = false, page, target, gone }) => {
  const ids = page.sections.map((candidate) => candidate.id);
  const alternative = JSON.parse(text);
  if (!alternative || !isText(alternative.name)) throw new Error('Die Alternative braucht "name"');
  if (!isText(alternative.why)) throw new Error('Die Alternative braucht "why"');
  if (isNew) {
    if (!isText(alternative.section?.id)) throw new Error('Die Alternative braucht eine eigene Abschnitts-"id"');
    if (ids.includes(alternative.section.id.trim())) {
      throw new Error(`Abschnitt "${alternative.section.id}" gibt es auf der Seite schon`);
    }
    if (alternative.section.after !== null && !isText(alternative.section.after)) {
      throw new Error(
        'Die Alternative braucht in "section" ein "after": eine Abschnitts-"id", oder null für den Anfang',
      );
    }
    if (followedOf(alternative.section.after?.trim() ?? null, { ids, gone }) === undefined) {
      throw new Error(`Abschnitt "${alternative.section.after}" aus "after" gibt es auf der Seite nicht`);
    }
  }
  for (const key of isNew ? ['area'] : ['area', 'id']) {
    if (alternative.section && typeof alternative.section === 'object' && key in alternative.section) {
      throw new Error(`Die Alternative ändert "${key}" des Abschnitts: Studio ändert die Bereiche nicht per Runde`);
    }
  }

  if (alternative.only !== undefined && !['phone', 'desktop'].includes(alternative.only)) {
    throw new Error('"only" ist "phone" oder "desktop": die eine Größe, die die Alternative ändert');
  }

  const ownName = isText(alternative.section?.name) ? alternative.section.name.trim() : null;
  if (isNew && !ownName) throw new Error('Die Alternative braucht einen eigenen Abschnitts-"name"');
  const isReplace = alternative.replace === true;
  const place = !isNew && isPlaceChange(text) ? placeOf(alternative, { html, component }) : null;

  return {
    alternative: {
      id,
      name: alternative.name.trim(),
      why: alternative.why.trim(),
      recommended: alternative.recommended === true,
      ...(alternative.only ? { only: alternative.only } : {}),
      section: {
        ...(isNew
          ? {
              id: alternative.section.id.trim(),
              after: followedOf(alternative.section.after?.trim() ?? null, { ids, gone }),
            }
          : {}),
        name: ((isNew || isReplace) && ownName) || target?.name,
      },
      ...(place ? { place, free: null } : { free: { html, css } }),
    },
    replace: isReplace && !place,
    note: isText(alternative.note) ? alternative.note.trim() : '',
    replies: alternative.replies === undefined ? [] : repliesOf(alternative.replies),
  };
};

/** Parses one round of a section's alternatives from its alternative files (`[{ id, text, html, css }]`, one per alternative; `html` and `css` are returned as its `free`); `page` is the parsed page the section belongs to, `file` its `page.json` path; with `component`, `section` is the id of a component `page` places. A broken alternative is left out and only it is named in `errors` (`{ id, message }`); `round` is null while no alternative is valid; an only alternative is not `recommended`; `files` counts the alternative files. */
export function sectionRoundOf(
  files,
  { section, number, page, file = PAGE_FILE, after = false, component = false, gone = {} },
) {
  const target = (component ? page?.components : page?.sections)?.find((candidate) => candidate.id === section);
  if (!target && !after) throw new Error(`Abschnitt "${section}" gibt es in ${file} nicht`);
  const errors = [];
  const parsed = [];
  for (const alternativeFile of files) {
    const { id } = alternativeFile;
    try {
      parsed.push(alternativeOf(alternativeFile, { isNew: after, component, page, target, gone }));
    } catch (error) {
      errors.push({ id, message: error.message });
    }
  }
  if (!parsed.length) return { round: null, errors };
  const named = parsed.find((one) => one.alternative.recommended) ?? parsed[0];

  return {
    round: {
      section,
      replace: !after && parsed.some((one) => one.replace),
      ...(after ? { after: true } : {}),
      ...(component ? { component: true } : {}),
      number,
      files: files.length,
      note: named.note || (parsed.find((one) => one.note)?.note ?? ''),
      replies: [...new Set(parsed.flatMap((one) => one.replies))],
      alternatives: parsed.map(({ alternative }) => ({
        ...alternative,
        recommended: alternative.recommended && parsed.length > 1,
      })),
    },
    errors,
  };
}

const LAYOUT_ROUND_DIR = /^layouts-round-([1-9]\d*)$/u;

/** The round number of a layout round folder such as `layouts-round-1`, else null. */
export const layoutRoundNumberOf = (dir) => {
  const match = LAYOUT_ROUND_DIR.exec(dir);
  const number = match ? Number(match[1]) : null;

  return Number.isSafeInteger(number) ? number : null;
};

const ROUND_FILE = /^([a-z0-9][a-z0-9-]*)\.json$/u;

/** The variant or alternative id of a file in a round folder such as `seitenleiste.json`, else null. */
export const roundFileIdOf = (file) => ROUND_FILE.exec(file)?.[1] ?? null;

/** Parses one variant of a layout round from its `<id>.json` (`name`, `why`, `recommended`, and `place` in a round Studio planned) and its `html` and `css`. With `content` (its own `{ html, css }`) it is one of a further page: `html` and `css` are the whole page around it, `error` says why it cannot stand there. */
export function layoutVariantOf(text, id, { html, css, content, error: refused } = {}) {
  const data = JSON.parse(text);
  if (!data || !isText(data.name)) throw new Error('Die Variante braucht "name"');
  if (!isText(data.why)) throw new Error('Die Variante braucht "why"');
  if (content && !isText(data.page?.name)) throw new Error('"page" braucht den "name" der Seite');
  let page;
  try {
    page = freePageOf(content ?? { html, css });
  } catch (error) {
    throw new Error(`${id}.html: ${error.message}`, { cause: error });
  }
  if (refused) throw new Error(refused);
  if (content) page = { ...freePageOf({ html, css }), name: data.page.name.trim() };
  const head = { id, name: data.name.trim(), why: data.why.trim(), recommended: data.recommended === true };

  return {
    ...head,
    look: content || data.foundations === undefined ? null : lookOf(data.foundations, head),
    note: isText(data.note) ? data.note.trim() : '',
    replies: data.replies === undefined ? [] : repliesOf(data.replies),
    place: Number.isInteger(data.place) ? data.place : Infinity,
    layout: 'free',
    key: content && JSON.stringify([content.html, content.css]),
    page,
  };
}

/** Whether the file `text` of a variant or alternative recommends it, also when the rest of it is broken. */
export const recommendsIn = (text) => {
  try {
    return JSON.parse(text)?.recommended === true;
  } catch {
    return false;
  }
};

/** Parses one layout round from its variant files (`[{ id, text, html, css }]`, one per variant, see `layoutVariantOf`). A broken variant is left out and only it is named in `errors` (`{ id, message }`); every other variant still shows. A further page's variant with the same content as an earlier one is left out the same way. The variants stand by their `place`, those without one after them in the order of the files. `round` is null while no variant is valid; an only variant is not `recommended`; `files` counts the variant files, `recommendsLeftOut` says that a broken one, or one of `leftOut` that the caller could not read, was recommended. */
export function layoutRoundOf(files, number, { hasFoundations = true, leftOut = [] } = {}) {
  const needsLook = !hasFoundations && files.some(({ text, content }) => !content && bringsLook(text));
  const errors = [];
  const variants = [];
  for (const { id, text, html, css, content, error: refused } of files) {
    try {
      const variant = layoutVariantOf(text, id, { html, css, content, error: refused });
      if (needsLook && !variant.look) throw new Error(missingLookOf(variant.name));
      const twin = variant.key === undefined ? null : variants.find((candidate) => candidate.key === variant.key);
      if (twin) {
        throw new Error(
          `Die Varianten „${twin.name}“ und „${variant.name}“ zeigen denselben Inhalt. Jede Variante braucht einen klar anderen Aufbau des Inhalts.`,
        );
      }
      variants.push(variant);
    } catch (error) {
      errors.push({ id, message: error.message });
    }
  }
  if (!variants.length) return { round: null, errors };
  variants.sort((a, b) => (a.place === b.place ? 0 : a.place - b.place));
  const named = variants.find((variant) => variant.recommended) ?? variants[0];
  const broken = files.filter(({ id }) => errors.some((error) => error.id === id));
  const recommendsLeftOut = [...leftOut, ...broken].some(({ text }) => recommendsIn(text));

  return {
    round: {
      number,
      files: files.length,
      note: named.note || (variants.find((variant) => variant.note)?.note ?? ''),
      replies: [...new Set(variants.flatMap((variant) => variant.replies))],
      ...(recommendsLeftOut ? { recommendsLeftOut } : {}),
      ...(files.some(({ content }) => content) ? { name: named.page.name } : {}),
      variants: variants.map(({ id, name, why, recommended, layout, page, look }) => ({
        id,
        name,
        why,
        recommended: recommended && variants.length > 1,
        layout,
        page,
        look: look && lookInRoundOf(look, number, id),
      })),
    },
    errors,
  };
}

/** The newest of `rounds` for each target, as the counts „Aufbau“ and „Seiten“ show; none for a target whose newest round has no drawn variant. */
export const newestRoundsOf = (rounds) => {
  const newest = new Map();
  for (const round of rounds) {
    const key = `${round.kind}:${round.targetId}`;
    if ((newest.get(key)?.number ?? 0) <= round.number) newest.set(key, round);
  }

  return [...newest.values()].filter(({ count }) => count > 0);
};
