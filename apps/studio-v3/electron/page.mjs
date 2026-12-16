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

const sectionOf = (section, index) => {
  const where = `Abschnitt ${index + 1}`;
  if (!section || !isText(section.id)) throw new Error(`${where} braucht "id"`);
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
  };
};

/** The icon names the sections of a parsed page use. */
export const pageIconsOf = (page) =>
  (page?.sections ?? []).flatMap((section) =>
    (Array.isArray(section.content.items) ? section.content.items : []).map((item) => item?.icon).filter(isText),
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
