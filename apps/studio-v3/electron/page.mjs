import { JSDOM } from 'jsdom';
import {
  freePageErrorsOf,
  freePageNodesOf,
  freeRefsOf,
  freeTreeOf,
  headlessRoleErrorsOf,
  partChildErrorsOf,
  scopedCssOf,
} from '../src/app/free-section.ts';
import { markCurrentPage } from '../src/app/current-page.ts';
import { headlessOf, sdkPartRowOf } from '../src/app/sdk-parts.ts';
import { freeSectionsOf, outermostSectionsOf } from '../src/canvas/free-page-frame.ts';
import { repliesOf } from './replies.mjs';

export const PAGE_FILE = 'pages/start/page.json';

const isText = (value) => typeof value === 'string' && value.trim() !== '';

/** A free section body `{ name, purpose, html, css }`, checked by the same parser and scoper Studio renders with. */
const freeBodyOf = (body, where) => {
  if (!body || typeof body !== 'object') throw new Error(`${where} braucht einen Abschnitt`);
  for (const key of ['name', 'purpose', 'html']) {
    if (!isText(body[key])) throw new Error(`${where} braucht "${key}"`);
  }
  const css = typeof body.css === 'string' ? body.css : '';
  try {
    freeTreeOf(body.html);
    scopedCssOf(css, { scope: '[data-studio-section]' });
  } catch (error) {
    throw new Error(`${where}: ${error.message}`, { cause: error });
  }

  return { name: body.name.trim(), purpose: body.purpose.trim(), html: body.html, css };
};

/** The named areas of a page; `main` holds the content. Studio only names them, the page's `layoutCss` lays them out. */
export const PAGE_AREAS = ['top', 'side', 'main', 'bottom', 'floating'];

/** The area field of a section: none for `main`, `area` otherwise. */
const areaFieldsOf = (section, where) => {
  const area = section.area ?? 'main';
  if (!PAGE_AREAS.includes(area)) throw new Error(`${where}: "area" ist eins von ${PAGE_AREAS.join(', ')}`);

  return area === 'main' ? {} : { area };
};

const sectionOf = (section, index) => {
  const where = `Abschnitt ${index + 1}`;
  if (!section || !isText(section.id)) throw new Error(`${where} braucht "id"`);
  if (!isText(section.why)) throw new Error(`${where} ("${section.id}") braucht "why"`);

  return {
    id: section.id.trim(),
    ...freeBodyOf(section, `${where} ("${section.id}")`),
    why: section.why.trim(),
    ...areaFieldsOf(section, `${where} ("${section.id}")`),
  };
};

/** The page's layout CSS, checked by the scoper Studio renders it with; empty when the page has none. */
const layoutCssOf = (layoutCss) => {
  if (layoutCss === undefined) return '';
  if (typeof layoutCss !== 'string') throw new Error('"layoutCss" ist CSS als Text');
  try {
    scopedCssOf(layoutCss, { scope: '[data-studio-page]' });
  } catch (error) {
    throw new Error(`"layoutCss": ${error.message}`, { cause: error });
  }

  return layoutCss;
};

const refsOfBodies = (bodies) => bodies.map((body) => freeRefsOf(freeTreeOf(body.html)));

/** The parsed nodes of a free page's html, read with the free-page parser that Studio renders it with. */
export const freePageTreeOf = (html) => freePageNodesOf(new JSDOM(html).window.document.body);

/** The sections of a parsed page that carry their own markup: none for a free page, whose markup is one file. */
export const sectionBodiesOf = (page) => (page?.free ? [] : (page?.sections ?? []));

/** The icon names the sections of a parsed page use. */
export const pageIconsOf = (page) => refsOfBodies(sectionBodiesOf(page)).flatMap((refs) => refs.icons);

/** The bodies of the native sections the alternatives of `rounds` hold; one of a split page is a template, checked by its refusals. */
const roundBodiesOf = (rounds) =>
  rounds.flatMap((round) => round.alternatives.filter(({ free }) => !free).map(({ section }) => section));

/** The part refs a parsed page and its shown section rounds use, each once. */
export const partRefsOf = (page, rounds = []) => [
  ...new Set(
    [
      ...refsOfBodies([...sectionBodiesOf(page), ...roundBodiesOf(rounds)]),
      ...(page?.free?.html ? [freeRefsOf(freePageTreeOf(page.free.html))] : []),
    ].flatMap((refs) => Object.keys(refs.parts)),
  ),
];

/** The `studio-role` errors of a parsed page and its shown section rounds against the parts of `parts.json` (`stored.parts`). */
export const pageRoleErrorsOf = (page, rounds = [], stored = null) => {
  const partOf = (ref) => {
    const part = stored?.parts?.[ref];

    return part ? { kind: part.kind, headless: headlessOf(part.kind, part.tier) } : undefined;
  };
  const bodies = [...sectionBodiesOf(page), ...roundBodiesOf(rounds)];

  const triggerKindOf = (ref) => {
    const kind = stored?.parts?.[ref]?.kind;

    return kind && sdkPartRowOf(kind)?.shape === 'trigger' ? kind : undefined;
  };
  const freeBody = page?.free?.html ? new JSDOM(page.free.html).window.document.body : null;
  const freePage = freeBody ? [freePageNodesOf(freeBody)] : [];
  const freeErrors = freeBody ? freePageErrorsOf(freeBody).map((error) => `Seite "${START_PAGE_ID}": ${error}`) : [];

  return [
    ...new Set([
      ...bodies.flatMap((body) => {
        const nodes = freeTreeOf(body.html);

        return [...headlessRoleErrorsOf(nodes, partOf), ...partChildErrorsOf(nodes, triggerKindOf)];
      }),
      ...freePage.flatMap((nodes) => partChildErrorsOf(nodes, triggerKindOf)),
      ...freeErrors,
    ]),
  ];
};

export const START_PAGE_ID = 'start';

const START_PAGE_NAME = 'Startseite';

const PAGE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/** The chat line for a section round, move or drop on a free start page. */
export const FREE_SECTION_REFUSAL = 'Die Startseite ist eine freie Seite: Abschnitte einzeln ändern kommt später.';

/** The chat line for a further page while the start page is a free page. */
export const FREE_PAGES_REFUSAL = 'Weitere Seiten auf einer freien Startseite kommen später.';

const BOUND_SECTION_ATTRIBUTES = new Set(['[attr.data-section]', 'bind-attr.data-section']);

const bindsSectionIdIn = (source) =>
  [...source.querySelectorAll('*')].some((element) =>
    element.getAttributeNames().some((name) => BOUND_SECTION_ATTRIBUTES.has(name)),
  );

/** A free page from its two files, kept as written: `free` holds the html and css, `sections` the outermost elements with `data-section` in document order (each `{ id, name }`, the name from `data-name`, else the id, plus `only` when the section declares `data-only`). Throws when the html is missing, has no section (unless its template binds a section id, which only the render can see), an invalid or repeated section id, or a `data-only` other than `phone` or `desktop`. */
export function freePageOf({ html, css = '' }) {
  if (typeof html !== 'string') throw new Error('Die HTML-Datei fehlt');
  if (!html.trim()) throw new Error('Die HTML-Datei ist leer');
  const source = new JSDOM(html).window.document;
  const read = freeSectionsOf(source);
  if (read.error && !(outermostSectionsOf(source).length === 0 && bindsSectionIdIn(source))) {
    throw new Error(read.error);
  }

  return {
    name: START_PAGE_NAME,
    free: { html, css: typeof css === 'string' ? css : '' },
    sections: read.sections,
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

/** The files `{ html, css, source }` that hold the own sections of page `id` of a split product: a further page keeps them in `content.*`, its `page.*` is generated. */
export const ownFilesOf = (id) => {
  const { dir } = pageFilesOf(id);
  const name = id === START_PAGE_ID ? 'page' : 'content';

  return { html: `${dir}/${name}.html`, css: `${dir}/${name}.css`, source: `${dir}/${name}.component.ts` };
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

/** The names of the further pages a brief lists (`start/brief.json`, `pages`), without a page that has a folder under `pages/` yet. */
export const missingPagesOf = (brief, folderNames) => {
  const names = Array.isArray(brief?.pages) ? brief.pages : [];
  const seen = new Set([START_PAGE_ID, ...folderNames]);

  return names
    .filter((name) => typeof name === 'string' && name.trim())
    .map((name) => name.trim())
    .filter((name) => {
      const id = pageIdOf(name);
      if (!id || seen.has(id)) return false;
      seen.add(id);

      return true;
    });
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

/** Parses a page's `page.json` as an ordered list of free sections, each in one layout area (`main` when it names none); a page other than the start page names itself in `"name"`. A start page stored as `{ "free": true }` is the free page of `html` and `css`, its `page.html` and `page.css`; one stored as `{ "composed": true }` takes the html and css its elements compose to and is marked `composed`; a free page with `"split": true` is marked `split`. A further page is free only when split; it keeps its own `"name"`. */
export function pageOf(text, { id = START_PAGE_ID, html, css } = {}) {
  const data = JSON.parse(text);
  if (data?.free === true || data?.composed === true) {
    if (id !== START_PAGE_ID) {
      if (data.split !== true || data.composed === true) throw new Error('Nur die Startseite ist eine freie Seite');
      if (!isText(data.name)) throw new Error('Die Seite braucht "name"');

      return { ...freePageOf({ html, css }), name: data.name.trim(), split: true };
    }
    const page = freePageOf({ html, css });

    if (data.composed !== true) return data.split === true ? { ...page, split: true } : page;

    return data.pending !== true ? { ...page, composed: true } : page;
  }
  if (!data || !Array.isArray(data.sections) || data.sections.length === 0) {
    throw new Error('"sections" braucht mindestens einen Abschnitt');
  }
  if (id !== START_PAGE_ID && !isText(data.name)) throw new Error('Die Seite braucht "name"');
  const sections = data.sections.map(sectionOf);
  if (new Set(sections.map((section) => section.id)).size !== sections.length) {
    throw new Error('Jeder Abschnitt braucht eine eigene "id"');
  }

  if (!sections.some((section) => !section.area)) throw new Error('Die Seite braucht einen Abschnitt im Inhalt');
  const layoutCss = layoutCssOf(data.layoutCss);

  return {
    name: id === START_PAGE_ID ? START_PAGE_NAME : data.name.trim(),
    sections,
    ...(layoutCss ? { layoutCss } : {}),
    replies: repliesOf(data.replies),
  };
}

/** The key of `settledAt` a round settles under: the section id, or `new:<id>` for a new-section round, which counts its rounds apart. */
export const settleKeyOf = (section, after = false) => (after ? `new:${section}` : section);

export const PAGE_DIR = 'pages/start';
export const CHANGES_FILE = 'pages/start/changes.json';

/** The `settledAt` map of `changes.json` (section id to the newest round already settled by an adoption: that round and every older one is hidden); anything else is ignored. */
export const settledAtOf = (stored) =>
  Object.fromEntries(
    Object.entries(
      stored && typeof stored === 'object' && stored.settledAt && typeof stored.settledAt === 'object'
        ? stored.settledAt
        : {},
    ).filter(([, number]) => Number.isInteger(number)),
  );

/** The `asked` list of `changes.json` (ids of the sections the person named and that have no adoption since); anything else is ignored. */
export const askedOf = (stored) =>
  Array.isArray(stored?.asked) ? [...new Set(stored.asked.filter((id) => typeof id === 'string' && id))] : [];

const SECTION_ROUND_DIR = /^([a-z0-9-]+)-round-([1-9]\d*)$/u;

/** The section id and round number of a section round folder such as `vorteile-round-2`, else null; `layouts-round-N` is a layout round. */
export const sectionRoundDirOf = (dir) => {
  const match = SECTION_ROUND_DIR.exec(dir);

  const number = match ? Number(match[2]) : null;

  return match && match[1] !== 'layouts' && Number.isSafeInteger(number) ? { section: match[1], number } : null;
};

const NEW_SECTION_ROUND_DIR = /^new-after-([a-z0-9-]+)-round-([1-9]\d*)$/u;

/** The section id it follows and the round number of a new-section round folder such as `new-after-vorteile-round-1`, else null. */
export const newSectionRoundDirOf = (dir) => {
  const match = NEW_SECTION_ROUND_DIR.exec(dir);

  const number = match ? Number(match[2]) : null;

  return match && Number.isSafeInteger(number) ? { section: match[1], number } : null;
};

const splitBodyOf = ({ section, html, css }, target, { isNew, isReplace }) => {
  if (isNew && !isText(section.name)) throw new Error('Die Alternative braucht einen eigenen Abschnitts-"name"');

  return {
    section: { name: (isNew || isReplace) && isText(section?.name) ? section.name.trim() : target.name },
    free: { html, css },
  };
};

const alternativeOf = ({ id, text, html, css }, { isNew = false, page, target }) => {
  const ids = page.sections.map((candidate) => candidate.id);
  const alternative = JSON.parse(text);
  if (!alternative || !isText(alternative.name)) throw new Error('Die Alternative braucht "name"');
  if (!isText(alternative.why)) throw new Error('Die Alternative braucht "why"');
  if (isNew) {
    if (!isText(alternative.section?.id)) throw new Error('Die Alternative braucht eine eigene Abschnitts-"id"');
    if (ids.includes(alternative.section.id.trim())) {
      throw new Error(`Abschnitt "${alternative.section.id}" gibt es auf der Seite schon`);
    }
  }
  for (const key of isNew ? ['area'] : ['area', 'id']) {
    if (alternative.section && typeof alternative.section === 'object' && key in alternative.section) {
      throw new Error(`Die Alternative ändert "${key}" des Abschnitts: Studio ändert die Bereiche nicht per Runde`);
    }
  }

  const { section, free } = page.split
    ? splitBodyOf({ section: alternative.section, html, css }, target, {
        isNew,
        isReplace: alternative.replace === true,
      })
    : { section: freeBodyOf(alternative.section, `Alternative "${id}"`) };

  return {
    alternative: {
      id,
      name: alternative.name.trim(),
      why: alternative.why.trim(),
      recommended: alternative.recommended === true,
      section: {
        ...(isNew ? { id: alternative.section.id.trim() } : {}),
        ...section,
      },
      ...(free ? { free } : {}),
    },
    replace: alternative.replace === true,
    note: isText(alternative.note) ? alternative.note.trim() : '',
    replies: alternative.replies === undefined ? [] : repliesOf(alternative.replies),
  };
};

/** Parses one round of a section's alternatives from its alternative files (`[{ id, text }]`, one per alternative; of a split page also `html` and `css`, returned as the alternative's `free`); `page` is the parsed page the section belongs to, `file` its `page.json` path, `asked` the ids of the sections the person named (any other section refuses the whole round). A broken alternative is left out and only it is named in `errors` (`{ id, message }`); `round` is null while no alternative is valid; `files` counts the alternative files. */
export function sectionRoundOf(files, { section, number, page, file = PAGE_FILE, asked = [], after = false }) {
  const target = page?.sections.find((candidate) => candidate.id === section);
  if (!target) throw new Error(`Abschnitt "${section}" gibt es in ${file} nicht`);
  if (!asked.includes(section)) {
    const named = asked.map((id) => page.sections.find((candidate) => candidate.id === id)?.name ?? id);
    throw new Error(
      `Die Person hat ${named.length ? `nur ${named.map((name) => `„${name}“`).join(', ')}` : 'keinen Abschnitt'} genannt, nicht „${target.name}“: keine Runde dafür`,
    );
  }
  const errors = [];
  const parsed = [];
  for (const alternativeFile of files) {
    const { id } = alternativeFile;
    try {
      parsed.push(alternativeOf(alternativeFile, { isNew: after, page, target }));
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
      number,
      files: files.length,
      note: named.note || (parsed.find((one) => one.note)?.note ?? ''),
      replies: [...new Set(parsed.flatMap((one) => one.replies))],
      alternatives: parsed.map((one) => one.alternative),
    },
    errors,
  };
}

/** The page file text with section `sectionId` replaced by the whole body and why of `alternative`; the id and the area stay. */
export function pageWithAlternativeOf(text, sectionId, alternative, file = PAGE_FILE) {
  const data = JSON.parse(text);
  const at = data.sections.findIndex((section) => section.id === sectionId);
  if (at === -1) throw new Error(`Abschnitt "${sectionId}" gibt es in ${file} nicht`);
  const { id, area } = data.sections[at];
  data.sections[at] = {
    id,
    ...alternative.section,
    why: alternative.why,
    ...(area ? { area } : {}),
  };

  return `${JSON.stringify(data, null, 2)}\n`;
}

/** The page file text with the whole section of `alternative` inserted right after section `afterId`, in its area; every other section stays as it is. */
export function pageWithNewSectionOf(text, afterId, alternative, file = PAGE_FILE) {
  const data = JSON.parse(text);
  const at = data.sections.findIndex((section) => section.id === afterId);
  if (at === -1) throw new Error(`Abschnitt "${afterId}" gibt es in ${file} nicht`);
  const { id, ...body } = alternative.section;
  if (data.sections.some((section) => section.id === id)) throw new Error(`Abschnitt "${id}" gibt es in ${file} schon`);
  const { area } = data.sections[at];
  data.sections.splice(at + 1, 0, {
    id,
    ...body,
    why: alternative.why,
    ...(area ? { area } : {}),
  });

  return `${JSON.stringify(data, null, 2)}\n`;
}

/** The index of the nearest section after (`delta` 1) or before (-1) `at` in the same area, else -1. */
export const areaNeighbourOf = (sections, at, delta) => {
  const area = sections[at]?.area ?? 'main';
  for (let to = at + delta; to >= 0 && to < sections.length; to += delta) {
    if ((sections[to].area ?? 'main') === area) return to;
  }

  return -1;
};

/** The page file text with section `sectionId` swapped with its neighbour in the same area (`delta` -1 or 1); refuses a move out of the area. */
export function pageWithMoveOf(text, sectionId, delta, file = PAGE_FILE) {
  const data = JSON.parse(text);
  const at = data.sections.findIndex((section) => section.id === sectionId);
  if (at === -1) throw new Error(`Abschnitt "${sectionId}" gibt es in ${file} nicht`);
  if (delta !== -1 && delta !== 1) throw new Error('"delta" ist -1 oder 1');
  const to = areaNeighbourOf(data.sections, at, delta);
  if (to < 0) throw new Error(`Abschnitt "${sectionId}" kann nicht weiter dorthin`);
  [data.sections[at], data.sections[to]] = [data.sections[to], data.sections[at]];

  return `${JSON.stringify(data, null, 2)}\n`;
}

/** The page file text without section `sectionId`; refuses to drop the last section in the main area. */
export function pageWithoutSectionOf(text, sectionId, file = PAGE_FILE) {
  const data = JSON.parse(text);
  if (!data.sections.some((section) => section.id === sectionId)) {
    throw new Error(`Abschnitt "${sectionId}" gibt es in ${file} nicht`);
  }
  const rest = data.sections.filter((section) => section.id !== sectionId);
  if (!rest.some((section) => (section.area ?? 'main') === 'main')) throw new Error('Der letzte Abschnitt bleibt');
  data.sections = rest;

  return `${JSON.stringify(data, null, 2)}\n`;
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

const FRAME_AREAS = ['top', 'side', 'bottom', 'floating'];

/** The frame of a further page: the sections of the start page outside `main` and its layout CSS, read from the parsed start page. */
export const frameOf = (startPage) =>
  startPage && !startPage.free
    ? {
        sections: startPage.sections.filter((section) => FRAME_AREAS.includes(section.area)),
        ...(startPage.layoutCss ? { layoutCss: startPage.layoutCss } : {}),
      }
    : null;

const LINK_WRITER = {
  addClass: (element, name) => element.classList.add(name),
  removeClass: (element, name) => element.classList.remove(name),
  setAttribute: (element, name, value) => element.setAttribute(name, value),
  removeAttribute: (element, name) => element.removeAttribute(name),
};

/** `html` with the current-page state moved to the link of page `pageId`. Links carry `data-page="<page folder>"`; only those change (the "current" class the agent used and `aria-current`). A section without any `data-page` falls back to the nav link whose text is `name`. Other elements and navs stay as written. */
export const currentPageMarkedIn = (html, pageId, name) => {
  if (!/<nav\b|data-page/iu.test(html)) return html;
  const container = new JSDOM('').window.document.createElement('template');
  container.innerHTML = html;
  markCurrentPage(container.content, { pageId, name, renderer: LINK_WRITER });

  return container.innerHTML;
};

/** A further page: the variant's main sections between the frame's top sections and the rest of the frame, the frame's nav marking this page as the current one. */
const furtherPageOf = (name, pageId, { sections: mainSections, replies }, frame) => {
  const framed = frame.sections.map((section) => ({
    ...section,
    html: currentPageMarkedIn(section.html, pageId, name),
  }));
  const top = framed.filter((section) => section.area === 'top');
  const rest = framed.filter((section) => section.area !== 'top');
  const taken = frame.sections.map((section) => section.id);
  const clash = mainSections.find((section) => taken.includes(section.id));
  if (clash) {
    throw new Error(
      `Der Abschnitt "${clash.id}" im Inhalt trägt dieselbe "id" wie ein Abschnitt des Rahmens der Startseite; belegt sind: ${taken.map((id) => `"${id}"`).join(', ')}. Wähle für den Inhalt eine andere "id"`,
    );
  }

  return pageOf(
    JSON.stringify({
      name,
      sections: [...top, ...mainSections, ...rest],
      replies,
      ...(frame.layoutCss ? { layoutCss: frame.layoutCss } : {}),
    }),
    {
      id: 'further',
    },
  );
};

const mainOf = (rawPage, where) => {
  const parsed = pageOf(JSON.stringify({ name: 'x', sections: rawPage?.sections, replies: rawPage?.replies }), {
    id: 'further',
  });
  for (const section of parsed.sections) {
    if (section.area) {
      throw new Error(
        `${where}: Abschnitt "${section.id}" liegt im Bereich "${section.area}"; eine weitere Seite zeichnet nur den Inhalt (main), der Rahmen kommt von der Startseite`,
      );
    }
  }

  return { sections: parsed.sections, replies: parsed.replies };
};

/** Parses the `page.json` of a further page: only its main sections, the frame stays with the start page. */
export const furtherPageFileOf = (text, { id, file }) => {
  const page = pageOf(text, { id });
  mainOf(page, file);

  return page;
};

/** A further page as Studio shows it: its own main sections inside the frame of the start page as it is now. */
export const pageInFrameOf = (page, frame, pageId) => (frame ? furtherPageOf(page.name, pageId, page, frame) : page);

const contentKeyOf = (sections) => JSON.stringify(sections.map(({ html, css }) => [html, css]));

/** Parses one variant of a layout round. The start page's is a free page: `text` is its `<id>.json` (`name`, `why`, `recommended`) and `html`/`css` its two files. A further page's (`frame` set to `frameOf(startPage)`, `null` while the start page is missing) holds the page's `name` and only main sections, which Studio draws inside that frame. With `content` (its own `{ html, css }`) it is one on a split start page: `html` and `css` are the whole page around it, `error` says why it cannot stand there. */
export function layoutVariantOf(text, id, { frame, pageId, html, css, content, error: refused } = {}) {
  const isFramed = content !== undefined;
  const further = frame !== undefined && !isFramed;
  const data = JSON.parse(text);
  if (!data || !isText(data.name)) throw new Error('Die Variante braucht "name"');
  if (!isText(data.why)) throw new Error('Die Variante braucht "why"');
  let page;
  let key;
  if (isFramed) {
    if (!isText(data.page?.name)) throw new Error('"page" braucht den "name" der Seite');
    try {
      freePageOf(content);
    } catch (error) {
      throw new Error(`${id}.html: ${error.message}`, { cause: error });
    }
    if (refused) throw new Error(refused);
    page = { ...freePageOf({ html, css }), name: data.page.name.trim() };
    key = JSON.stringify([content.html, content.css]);
  } else if (further) {
    if (!isText(data.page?.name)) throw new Error('"page" braucht den "name" der Seite');
    if (!frame) throw new Error('Der Rahmen kommt von der Startseite: sie steht noch nicht');
    const main = mainOf(data.page, `Variante "${id}"`);
    page = furtherPageOf(data.page.name.trim(), pageId, main, frame);
    key = contentKeyOf(main.sections);
  } else {
    try {
      page = freePageOf({ html, css });
    } catch (error) {
      throw new Error(`${id}.html: ${error.message}`, { cause: error });
    }
  }

  return {
    id,
    name: data.name.trim(),
    why: data.why.trim(),
    recommended: data.recommended === true,
    note: isText(data.note) ? data.note.trim() : '',
    replies: data.replies === undefined ? [] : repliesOf(data.replies),
    layout: further ? 'main' : 'free',
    key,
    page,
  };
}

/** Parses one layout round from its variant files (`[{ id, text, html, css }]`, one per variant; `html`/`css` only for the start page). A broken variant is left out and only it is named in `errors` (`{ id, message }`); every other variant still shows. A further page's variant with the same content as an earlier one is left out the same way. `round` is null while no variant is valid; `files` counts the variant files. */
export function layoutRoundOf(files, number, { frame, pageId } = {}) {
  const errors = [];
  const variants = [];
  for (const { id, text, html, css, content, error: refused } of files) {
    try {
      const variant = layoutVariantOf(text, id, { frame, pageId, html, css, content, error: refused });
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
  const named = variants.find((variant) => variant.recommended) ?? variants[0];

  return {
    round: {
      number,
      files: files.length,
      note: named.note || (variants.find((variant) => variant.note)?.note ?? ''),
      replies: [...new Set(variants.flatMap((variant) => variant.replies))],
      ...(frame !== undefined || files.some(({ content }) => content) ? { name: named.page.name } : {}),
      variants: variants.map(({ id, name, why, recommended, layout, page }) => ({
        id,
        name,
        why,
        recommended,
        layout,
        page,
      })),
    },
    errors,
  };
}

/** The `page.json` of a free start page: its markup lives in `page.html` and `page.css` beside it. */
export const FREE_PAGE_JSON = `${JSON.stringify({ free: true }, null, 2)}\n`;

/** The `page.json` text of a picked further page from its variant file: only its name and main sections, since the frame is read from the start page. */
export const pageOfLayoutVariantOf = (text) => {
  const { page } = JSON.parse(text);
  const { sections, replies } = mainOf(page, 'Variante');

  return `${JSON.stringify({ name: page.name.trim(), sections, replies }, null, 2)}\n`;
};
