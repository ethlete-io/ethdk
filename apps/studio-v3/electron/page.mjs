import { freeRefsOf, freeTreeOf, scopedCssOf } from '../src/app/free-section.ts';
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

/** The layout areas of a page: `main` holds the content, `top` and `bottom` sit around it, `side` next to it, `floating` over the page at an anchor. */
export const PAGE_AREAS = ['top', 'side', 'main', 'bottom', 'floating'];

/** Where a `floating` section sits in the frame viewport. */
export const FLOATING_ANCHORS = ['top-start', 'top-center', 'top-end', 'bottom-start', 'bottom-center', 'bottom-end'];

const DEFAULT_ANCHOR = 'bottom-center';
const DEFAULT_SIDE = { edge: 'start', width: '24rem' };
const SIDE_WIDTH = /^\d+(?:\.\d+)?(?:rem|px)$/u;

/** The area fields of a section: none for `main`, `area` otherwise, plus `anchor` for a floating one. */
const areaFieldsOf = (section, where) => {
  const area = section.area ?? 'main';
  if (!PAGE_AREAS.includes(area)) throw new Error(`${where}: "area" ist eins von ${PAGE_AREAS.join(', ')}`);
  if (area === 'main') return {};
  if (area !== 'floating') return { area };
  const anchor = section.anchor ?? DEFAULT_ANCHOR;
  if (!FLOATING_ANCHORS.includes(anchor)) {
    throw new Error(`${where}: "anchor" ist eins von ${FLOATING_ANCHORS.join(', ')}`);
  }

  return { area, anchor };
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

/** The side area's edge (`start` or `end`) and width (rem or px) of a page that has a `side` section, else null. */
const sideOf = (side, sections) => {
  if (!sections.some((section) => section.area === 'side')) return null;
  const edge = side?.edge ?? DEFAULT_SIDE.edge;
  const width = side?.width ?? DEFAULT_SIDE.width;
  if (edge !== 'start' && edge !== 'end') throw new Error('"side.edge" ist "start" oder "end"');
  if (typeof width !== 'string' || !SIDE_WIDTH.test(width))
    throw new Error('"side.width" ist eine Breite in rem oder px');

  return { edge, width };
};

const refsOfBodies = (bodies) => bodies.map((body) => freeRefsOf(freeTreeOf(body.html)));

/** The icon names the sections of a parsed page use. */
export const pageIconsOf = (page) => refsOfBodies(page?.sections ?? []).flatMap((refs) => refs.icons);

/** The part refs a parsed page and its shown section rounds use, each once. */
export const partRefsOf = (page, rounds = []) => [
  ...new Set(
    refsOfBodies([
      ...(page?.sections ?? []),
      ...rounds.flatMap((round) => round.alternatives.map((alternative) => alternative.section)),
    ]).flatMap((refs) => Object.keys(refs.parts)),
  ),
];

export const START_PAGE_ID = 'start';

const START_PAGE_NAME = 'Startseite';

const PAGE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/** Whether `id` can name a page folder under `pages/`. */
export const isPageId = (id) => typeof id === 'string' && PAGE_ID.test(id);

/** The files of page `id` relative to the product folder: its folder, `page.json` and `changes.json`. */
export const pageFilesOf = (id) => {
  if (!isPageId(id)) throw new Error(`"${id}" ist keine Seiten-id`);
  const dir = `pages/${id}`;

  return { dir, page: `${dir}/page.json`, changes: `${dir}/changes.json` };
};

const TRANSLITERATED = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

/** The page id for a page name such as „Bibliotheksseite“: lowercase letters, digits and dashes. */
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

/** Parses a page's `page.json` as an ordered list of free sections, each in one layout area (`main` when it names none); a page other than the start page names itself in `"name"`. */
export function pageOf(text, { id = START_PAGE_ID } = {}) {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.sections) || data.sections.length === 0) {
    throw new Error('"sections" braucht mindestens einen Abschnitt');
  }
  if (id !== START_PAGE_ID && !isText(data.name)) throw new Error('Die Seite braucht "name"');
  const sections = data.sections.map(sectionOf);
  if (new Set(sections.map((section) => section.id)).size !== sections.length) {
    throw new Error('Jeder Abschnitt braucht eine eigene "id"');
  }

  if (!sections.some((section) => !section.area)) throw new Error('Die Seite braucht einen Abschnitt im Inhalt');
  const side = sideOf(data.side, sections);

  return {
    name: id === START_PAGE_ID ? START_PAGE_NAME : data.name.trim(),
    sections,
    ...(side ? { side } : {}),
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

const SECTION_ROUND_FILE = /^([a-z0-9-]+)-round-([1-9]\d*)\.json$/;

/** The section id and round number of a section round file name such as `vorteile-round-2.json`, else null. */
export const sectionRoundFileOf = (file) => {
  const match = SECTION_ROUND_FILE.exec(file);

  const number = match ? Number(match[2]) : null;

  return match && Number.isSafeInteger(number) ? { section: match[1], number } : null;
};

const NEW_SECTION_ROUND_FILE = /^new-after-([a-z0-9-]+)-round-([1-9]\d*)\.json$/;

/** The section id it follows and the round number of a new-section round file name such as `new-after-serien-round-1.json`, else null. */
export const newSectionRoundFileOf = (file) => {
  const match = NEW_SECTION_ROUND_FILE.exec(file);

  const number = match ? Number(match[2]) : null;

  return match && Number.isSafeInteger(number) ? { section: match[1], number } : null;
};

const alternativeOf = (alternative, index, { isNew = false, ids = [] } = {}) => {
  const where = `Alternative ${index + 1}`;
  if (!alternative || !isText(alternative.id) || !isText(alternative.name)) {
    throw new Error(`${where} braucht "id" und "name"`);
  }
  if (!isText(alternative.why)) throw new Error(`${where} ("${alternative.id}") braucht "why"`);
  if (isNew) {
    if (!isText(alternative.section?.id))
      throw new Error(`${where} ("${alternative.id}") braucht eine eigene Abschnitts-"id"`);
    if (ids.includes(alternative.section.id.trim())) {
      throw new Error(
        `${where} ("${alternative.id}"): Abschnitt "${alternative.section.id}" gibt es auf der Seite schon`,
      );
    }
  }
  for (const key of isNew ? ['area', 'anchor'] : ['area', 'anchor', 'id']) {
    if (alternative.section && typeof alternative.section === 'object' && key in alternative.section) {
      throw new Error(
        `${where} ("${alternative.id}") ändert "${key}" des Abschnitts: Studio ändert die Bereiche nicht per Runde`,
      );
    }
  }

  return {
    id: alternative.id.trim(),
    name: alternative.name.trim(),
    why: alternative.why.trim(),
    recommended: alternative.recommended === true,
    section: {
      ...(isNew ? { id: alternative.section.id.trim() } : {}),
      ...freeBodyOf(alternative.section, `${where} ("${alternative.id}")`),
    },
  };
};

/** Parses one round of a section's alternatives; `page` is the parsed page the section belongs to, `file` its `page.json` path, `asked` the ids of the sections the person named (any other section is refused). */
export function sectionRoundOf(text, { section, number, page, file = PAGE_FILE, asked = [], after = false }) {
  const target = page?.sections.find((candidate) => candidate.id === section);
  if (!target) throw new Error(`Abschnitt "${section}" gibt es in ${file} nicht`);
  if (!asked.includes(section)) {
    const named = asked.map((id) => page.sections.find((candidate) => candidate.id === id)?.name ?? id);
    throw new Error(
      `Die Person hat ${named.length ? `nur ${named.map((name) => `„${name}“`).join(', ')}` : 'keinen Abschnitt'} genannt, nicht „${target.name}“: keine Runde dafür`,
    );
  }
  const data = JSON.parse(text);
  const replace = !after && data?.replace === true;
  const [least, most] = replace ? [3, 4] : [2, 3];
  if (
    !data ||
    !Array.isArray(data.alternatives) ||
    data.alternatives.length < least ||
    data.alternatives.length > most
  ) {
    throw new Error(
      replace
        ? '"alternatives" braucht drei oder vier Alternativen'
        : '"alternatives" braucht zwei oder drei Alternativen',
    );
  }
  const ids = page.sections.map((candidate) => candidate.id);
  const alternatives = data.alternatives.map((alternative, index) =>
    alternativeOf(alternative, index, { isNew: after, ids }),
  );
  if (after && new Set(alternatives.map((alternative) => alternative.section.id)).size !== alternatives.length) {
    throw new Error('Jede Alternative braucht eine eigene Abschnitts-"id"');
  }
  if (new Set(alternatives.map((alternative) => alternative.id)).size !== alternatives.length) {
    throw new Error('Jede Alternative braucht eine eigene "id"');
  }
  if (alternatives.filter((alternative) => alternative.recommended).length !== 1) {
    throw new Error('Genau eine Alternative braucht "recommended": true');
  }

  return {
    section,
    replace,
    ...(after ? { after: true } : {}),
    number,
    note: isText(data.note) ? data.note.trim() : '',
    replies: repliesOf(data.replies),
    alternatives,
  };
}

/** The page file text with section `sectionId` replaced by the whole body and why of `alternative`; the id and the area stay. */
export function pageWithAlternativeOf(text, sectionId, alternative, file = PAGE_FILE) {
  const data = JSON.parse(text);
  const at = data.sections.findIndex((section) => section.id === sectionId);
  if (at === -1) throw new Error(`Abschnitt "${sectionId}" gibt es in ${file} nicht`);
  const { id, area, anchor } = data.sections[at];
  data.sections[at] = {
    id,
    ...alternative.section,
    why: alternative.why,
    ...(area ? { area } : {}),
    ...(anchor ? { anchor } : {}),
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
  const { area, anchor } = data.sections[at];
  data.sections.splice(at + 1, 0, {
    id,
    ...body,
    why: alternative.why,
    ...(area ? { area } : {}),
    ...(anchor ? { anchor } : {}),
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

const LAYOUT_ROUND_FILE = /^layouts-round-([1-9]\d*)\.json$/u;

/** The round number of a start-page layout round file such as `layouts-round-1.json`, else null. */
export const layoutRoundNumberOf = (file) => {
  const match = LAYOUT_ROUND_FILE.exec(file);
  const number = match ? Number(match[1]) : null;

  return Number.isSafeInteger(number) ? number : null;
};

/** The layout of a parsed page: its areas besides `main`, each floating anchor and the side edge, e.g. `side:start + bottom`; `main` alone when it has none. */
export const pageLayoutKeyOf = (page) => {
  const parts = new Set();
  for (const section of page.sections) {
    if (!section.area) continue;
    if (section.area === 'floating') parts.add(`floating:${section.anchor}`);
    else if (section.area === 'side') parts.add(`side:${page.side?.edge ?? DEFAULT_SIDE.edge}`);
    else parts.add(section.area);
  }

  return [...parts].sort().join(' + ') || 'main';
};

const FRAME_AREAS = ['top', 'side', 'bottom', 'floating'];

/** The frame of a further page: the sections of the start page outside `main` and its side edge, read from the parsed start page. */
export const frameOf = (startPage) =>
  startPage
    ? {
        sections: startPage.sections.filter((section) => FRAME_AREAS.includes(section.area)),
        ...(startPage.side ? { side: startPage.side } : {}),
      }
    : null;

/** A further page: the variant's main sections between the frame's top sections and the rest of the frame. */
const furtherPageOf = (name, { sections: mainSections, replies }, frame) => {
  const top = frame.sections.filter((section) => section.area === 'top');
  const rest = frame.sections.filter((section) => section.area !== 'top');

  return pageOf(
    JSON.stringify({
      name,
      sections: [...top, ...mainSections, ...rest],
      replies,
      ...(frame.side ? { side: frame.side } : {}),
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
export const pageInFrameOf = (page, frame) => (frame ? furtherPageOf(page.name, page, frame) : page);

const contentKeyOf = (sections) => JSON.stringify(sections.map(({ html, css }) => [html, css]));

/** Parses one round of whole page variants (two or three). The start page's variants each have their own layout; a further page's (`frame` set to `frameOf(startPage)`, `null` while the start page is missing) hold only main sections, which Studio draws inside that frame; two variants with the same layout or the same content are refused and both named. */
export function layoutRoundOf(text, number, { frame } = {}) {
  const further = frame !== undefined;
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.variants) || data.variants.length < 2 || data.variants.length > 3) {
    throw new Error('"variants" braucht zwei oder drei ganze Seiten');
  }
  if (further && !isText(data.name)) throw new Error('Die Runde braucht den "name" der Seite');
  if (further && !frame) throw new Error('Der Rahmen kommt von der Startseite: sie steht noch nicht');
  const variants = data.variants.map((variant, index) => {
    const where = `Variante ${index + 1}`;
    if (!variant || !isText(variant.id) || !isText(variant.name)) throw new Error(`${where} braucht "id" und "name"`);
    if (!isText(variant.why)) throw new Error(`${where} ("${variant.id}") braucht "why"`);
    let page;
    let key;
    try {
      if (further) {
        const main = mainOf(variant.page, `${where} ("${variant.id}")`);
        page = furtherPageOf(data.name.trim(), main, frame);
        key = contentKeyOf(main.sections);
      } else {
        page = pageOf(JSON.stringify(variant.page ?? null));
      }
    } catch (error) {
      throw new Error(
        error.message.startsWith(where) ? error.message : `${where} ("${variant.id}"): ${error.message}`,
        {
          cause: error,
        },
      );
    }

    return {
      id: variant.id.trim(),
      name: variant.name.trim(),
      why: variant.why.trim(),
      recommended: variant.recommended === true,
      layout: further ? 'main' : pageLayoutKeyOf(page),
      key: key ?? pageLayoutKeyOf(page),
      page,
    };
  });
  if (new Set(variants.map((variant) => variant.id)).size !== variants.length) {
    throw new Error('Jede Variante braucht eine eigene "id"');
  }
  if (variants.filter((variant) => variant.recommended).length !== 1) {
    throw new Error('Genau eine Variante braucht "recommended": true');
  }
  for (const [index, variant] of variants.entries()) {
    const twin = variants.slice(0, index).find((candidate) => candidate.key === variant.key);
    if (twin) {
      throw new Error(
        further
          ? `Die Varianten „${twin.name}“ und „${variant.name}“ zeigen denselben Inhalt. Jede Variante braucht einen klar anderen Aufbau des Inhalts.`
          : `Die Varianten „${twin.name}“ und „${variant.name}“ haben denselben Aufbau (${variant.layout}). Jede Variante braucht einen klar anderen Aufbau: andere Bereiche oder andere Anker.`,
      );
    }
  }

  return {
    number,
    note: isText(data.note) ? data.note.trim() : '',
    replies: repliesOf(data.replies),
    ...(further ? { name: data.name.trim() } : {}),
    variants: variants.map(({ id, name, why, recommended, layout, page }) => ({
      id,
      name,
      why,
      recommended,
      layout,
      page,
    })),
  };
}

/** The `page.json` text of a picked layout variant: exactly the page the agent wrote in its round file; for a further page (`further: true`) only its name and main sections, since the frame is read from the start page. */
export const pageOfLayoutVariantOf = (text, id, { further = false } = {}) => {
  const data = JSON.parse(text);
  const variant = data.variants.find((candidate) => candidate?.id?.trim() === id);
  if (!variant) throw new Error(`Variante ${id} nicht gefunden`);
  if (!further) return `${JSON.stringify(variant.page, null, 2)}\n`;
  const { sections, replies } = mainOf(variant.page, `Variante ${id}`);

  return `${JSON.stringify({ name: data.name.trim(), sections, replies }, null, 2)}\n`;
};
