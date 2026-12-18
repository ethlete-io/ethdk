import { freeRefsOf, freeTreeOf, scopedCssOf } from '../src/app/free-section.ts';
import { repliesOf } from './replies.mjs';

export const PAGE_FILE = 'pages/start/page.json';

export const SECTION_LAYOUTS = {
  header: ['left', 'center'],
  hero: ['split', 'center', 'full'],
  benefits: ['cards', 'list'],
  products: ['grid', 'row'],
  reviews: ['cards', 'quote'],
  faq: ['list', 'columns'],
  newsletter: ['inline', 'card'],
  footer: ['simple', 'cols'],
};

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
    scopedCssOf(css, '[data-studio-section]');
  } catch (error) {
    throw new Error(`${where}: ${error.message}`, { cause: error });
  }

  return { name: body.name.trim(), purpose: body.purpose.trim(), html: body.html, css };
};

export const isFreeSection = (section) => typeof section?.html === 'string';

const sectionOf = (section, index) => {
  const where = `Abschnitt ${index + 1}`;
  if (!section || !isText(section.id)) throw new Error(`${where} braucht "id"`);
  if (isFreeSection(section)) {
    if (!isText(section.why)) throw new Error(`${where} ("${section.id}") braucht "why"`);

    return { id: section.id.trim(), ...freeBodyOf(section, `${where} ("${section.id}")`), why: section.why.trim() };
  }
  const layouts = SECTION_LAYOUTS[section.type];
  if (!layouts) {
    throw new Error(
      `${where} ("${section.id}"): "type" "${section.type}" gibt es nicht, erlaubt sind ${Object.keys(SECTION_LAYOUTS).join(', ')}`,
    );
  }
  if (!layouts.includes(section.layout)) {
    throw new Error(
      `${where} ("${section.id}"): "layout" "${section.layout}" gibt es für ${section.type} nicht, erlaubt sind ${layouts.join(', ')}`,
    );
  }
  if (!section.content || typeof section.content !== 'object' || Array.isArray(section.content)) {
    throw new Error(`${where} ("${section.id}") braucht "content" als Objekt`);
  }
  if (!isText(section.why)) throw new Error(`${where} ("${section.id}") braucht "why"`);

  return {
    id: section.id.trim(),
    type: section.type,
    layout: section.layout,
    content: section.content,
    why: section.why.trim(),
    ...(isText(section.name) ? { name: section.name.trim() } : {}),
  };
};

/** The icon names the sections of a parsed page use. */
export const pageIconsOf = (page) =>
  (page?.sections ?? []).flatMap((section) =>
    isFreeSection(section)
      ? freeRefsOf(freeTreeOf(section.html)).icons
      : (Array.isArray(section.content.items) ? section.content.items : []).map((item) => item?.icon).filter(isText),
  );

/** Parses `pages/start/page.json`, the start page as an ordered list of sections from the fixed catalog. */
export function pageOf(text) {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.sections) || data.sections.length === 0) {
    throw new Error('"sections" braucht mindestens einen Abschnitt');
  }
  const sections = data.sections.map(sectionOf);
  if (new Set(sections.map((section) => section.id)).size !== sections.length) {
    throw new Error('Jeder Abschnitt braucht eine eigene "id"');
  }

  return { sections, replies: repliesOf(data.replies) };
}

export const PAGE_DIR = 'pages/start';
export const WALK_FILE = 'pages/start/walk.json';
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

const SECTION_ROUND_FILE = /^([a-z0-9-]+)-round-([1-9]\d*)\.json$/;

/** The section id and round number of a section round file name such as `vorteile-round-2.json`, else null. */
export const sectionRoundFileOf = (file) => {
  const match = SECTION_ROUND_FILE.exec(file);

  const number = match ? Number(match[2]) : null;

  return match && Number.isSafeInteger(number) ? { section: match[1], number } : null;
};

const alternativeOf = (sectionType, replace, alternative, index) => {
  const where = `Alternative ${index + 1}`;
  if (!alternative || !isText(alternative.id) || !isText(alternative.name)) {
    throw new Error(`${where} braucht "id" und "name"`);
  }
  if (!sectionType) {
    if (!isText(alternative.why)) throw new Error(`${where} ("${alternative.id}") braucht "why"`);

    return {
      id: alternative.id.trim(),
      name: alternative.name.trim(),
      why: alternative.why.trim(),
      recommended: alternative.recommended === true,
      section: freeBodyOf(alternative.section, `${where} ("${alternative.id}")`),
    };
  }
  const type = replace ? alternative.type : (alternative.type ?? sectionType);
  if (!SECTION_LAYOUTS[type]) {
    throw new Error(
      `${where} ("${alternative.id}"): "type" "${type}" gibt es nicht, erlaubt sind ${Object.keys(SECTION_LAYOUTS).join(', ')}`,
    );
  }
  if (replace && type === sectionType) {
    throw new Error(
      `${where} ("${alternative.id}"): eine Ersatz-Alternative braucht einen anderen "type" als ${sectionType}`,
    );
  }
  if (!replace && type !== sectionType) {
    throw new Error(`${where} ("${alternative.id}"): "type" muss ${sectionType} sein`);
  }
  const layouts = SECTION_LAYOUTS[type];
  if (!layouts.includes(alternative.layout)) {
    throw new Error(
      `${where} ("${alternative.id}"): "layout" "${alternative.layout}" gibt es für ${type} nicht, erlaubt sind ${layouts.join(', ')}`,
    );
  }
  if (!alternative.content || typeof alternative.content !== 'object' || Array.isArray(alternative.content)) {
    throw new Error(`${where} ("${alternative.id}") braucht "content" als Objekt`);
  }
  if (!isText(alternative.why)) throw new Error(`${where} ("${alternative.id}") braucht "why"`);

  return {
    id: alternative.id.trim(),
    name: alternative.name.trim(),
    why: alternative.why.trim(),
    recommended: alternative.recommended === true,
    type,
    layout: alternative.layout,
    content: alternative.content,
  };
};

/** Parses one round of a section's alternatives; `page` is the parsed page the section belongs to. */
export function sectionRoundOf(text, { section, number, page }) {
  const target = page?.sections.find((candidate) => candidate.id === section);
  if (!target) throw new Error(`Abschnitt "${section}" gibt es in ${PAGE_FILE} nicht`);
  const data = JSON.parse(text);
  const replace = data?.replace === true;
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
  const alternatives = data.alternatives.map((alternative, index) =>
    alternativeOf(target.type, replace, alternative, index),
  );
  if (new Set(alternatives.map((alternative) => alternative.id)).size !== alternatives.length) {
    throw new Error('Jede Alternative braucht eine eigene "id"');
  }
  if (alternatives.filter((alternative) => alternative.recommended).length !== 1) {
    throw new Error('Genau eine Alternative braucht "recommended": true');
  }

  return {
    section,
    ...(isFreeSection(target) ? {} : { type: target.type }),
    replace,
    number,
    note: isText(data.note) ? data.note.trim() : '',
    replies: repliesOf(data.replies),
    alternatives,
  };
}

/** The walk through the page: which sections are done ("adopted" or "kept") and the first one still open, null when all are done. */
export function walkOf(page, stored) {
  const done = {};
  for (const section of page?.sections ?? []) {
    const state = stored && typeof stored === 'object' ? stored[section.id] : null;
    if (state === 'adopted' || state === 'kept') done[section.id] = state;
  }

  return { done, current: page?.sections.find((section) => !(section.id in done))?.id ?? null };
}

/** The page file text with section `sectionId` replaced by the layout, content and why of `alternative` (and its name when `named`); every other key stays. */
export function pageWithAlternativeOf(text, sectionId, alternative, named = false) {
  const data = JSON.parse(text);
  const at = data.sections.findIndex((section) => section.id === sectionId);
  if (at === -1) throw new Error(`Abschnitt "${sectionId}" gibt es in ${PAGE_FILE} nicht`);
  if (alternative.section) {
    data.sections[at] = { id: data.sections[at].id, ...alternative.section, why: alternative.why };

    return `${JSON.stringify(data, null, 2)}\n`;
  }
  const { type, layout, content, why, name } = alternative;
  data.sections[at] = {
    ...data.sections[at],
    ...(type ? { type } : {}),
    ...(named && isText(name) ? { name: name.trim() } : {}),
    layout,
    content,
    why,
  };

  return `${JSON.stringify(data, null, 2)}\n`;
}

/** The page file text with section `sectionId` swapped with its neighbour (`delta` -1 or 1); refuses a move out of range. */
export function pageWithMoveOf(text, sectionId, delta) {
  const data = JSON.parse(text);
  const at = data.sections.findIndex((section) => section.id === sectionId);
  if (at === -1) throw new Error(`Abschnitt "${sectionId}" gibt es in ${PAGE_FILE} nicht`);
  if (delta !== -1 && delta !== 1) throw new Error('"delta" ist -1 oder 1');
  const to = at + delta;
  if (to < 0 || to >= data.sections.length) throw new Error(`Abschnitt "${sectionId}" kann nicht weiter dorthin`);
  [data.sections[at], data.sections[to]] = [data.sections[to], data.sections[at]];

  return `${JSON.stringify(data, null, 2)}\n`;
}

/** The page file text without section `sectionId`; refuses to drop the last remaining section. */
export function pageWithoutSectionOf(text, sectionId) {
  const data = JSON.parse(text);
  if (!data.sections.some((section) => section.id === sectionId)) {
    throw new Error(`Abschnitt "${sectionId}" gibt es in ${PAGE_FILE} nicht`);
  }
  if (data.sections.length === 1) throw new Error('Der letzte Abschnitt bleibt');
  data.sections = data.sections.filter((section) => section.id !== sectionId);

  return `${JSON.stringify(data, null, 2)}\n`;
}
