import { freeRefsOf, freeTreeOf } from '../src/app/free-section.ts';
import { repliesOf } from './replies.mjs';

export const PARTS_FILE = 'parts.json';

export const APPEARANCES = {
  button: { variant: ['filled', 'outline', 'tonal', 'transparent'], size: ['xs', 'sm', 'md', 'lg', 'xl'] },
  card: { variant: ['elevated', 'outlined', 'filled'] },
};

const DEFAULT_PARTS = [
  { id: 'primary-button', kind: 'button', appearance: { variant: 'filled', size: 'md' } },
  { id: 'secondary-button', kind: 'button', appearance: { variant: 'outline', size: 'md' } },
  { id: 'header-button', kind: 'button', appearance: { variant: 'filled', size: 'sm' } },
  { id: 'card', kind: 'card', appearance: { variant: 'outlined' } },
];

const isText = (value) => typeof value === 'string' && value.trim() !== '';

const slotsOf = (section) => {
  if (typeof section.html === 'string') {
    return Object.entries(freeRefsOf(freeTreeOf(section.html)).parts).flatMap(([ref, count]) =>
      Array.from({ length: count }, () => ['part', ref]),
    );
  }
  const { type, layout, content } = section;
  const slots = [];
  if (type === 'header' && isText(content.button)) slots.push(['header.button', 'header-button']);
  if (type === 'hero') {
    if (isText(content.button)) slots.push(['hero.button', 'primary-button']);
    if (isText(content.secondary)) slots.push(['hero.secondary', 'secondary-button']);
  }
  const hasItems = Array.isArray(content.items) && content.items.length > 0;
  if (hasItems && ((type === 'benefits' && layout === 'cards') || type === 'products')) slots.push(['tile', 'card']);
  if (hasItems && type === 'reviews' && layout === 'cards') slots.push(['tile', 'card']);
  if (type === 'newsletter') {
    if (layout === 'card') slots.push(['box', 'card']);
    if (isText(content.button)) slots.push(['newsletter.button', 'primary-button']);
  }

  return slots;
};

/** Where each part is used on the live page, as `{ sectionId, slot }`; a dropped or replaced section drops out by itself. */
export const usedByOf = (page, partId) =>
  (page?.sections ?? []).flatMap((section) =>
    slotsOf(section)
      .filter(([, id]) => id === partId)
      .map(([slot]) => ({ sectionId: section.id, slot })),
  );

export function appearanceOf(kind, value, where = 'appearance') {
  const allowed = APPEARANCES[kind];
  if (!allowed)
    throw new Error(`Teil-Art "${kind}" gibt es nicht, erlaubt sind ${Object.keys(APPEARANCES).join(', ')}`);
  if (!value || typeof value !== 'object') throw new Error(`${where} braucht ein Objekt`);
  const appearance = {};
  for (const [key, values] of Object.entries(allowed)) {
    if (!values.includes(value[key])) {
      throw new Error(
        `${where}: "${key}" "${value[key]}" gibt es für ${kind} nicht, erlaubt sind ${values.join(', ')}`,
      );
    }
    appearance[key] = value[key];
  }

  return appearance;
}

const recordOf = (value, fallback) => {
  const kind = value.kind ?? fallback?.kind;
  const planned = Array.isArray(value.planned) ? value.planned : (fallback?.planned ?? []);

  const name = isText(value.name) ? value.name.trim() : fallback?.name;

  return {
    id: value.id,
    ...(name ? { name } : {}),
    kind,
    appearance: appearanceOf(kind, value.appearance ?? fallback?.appearance, `Teil "${value.id}"`),
    inherited: typeof value.inherited === 'boolean' ? value.inherited : (fallback?.inherited ?? true),
    ...(isText(value.reason) ? { reason: value.reason.trim() } : {}),
    planned,
  };
};

/** Parses `parts.json` (`{ parts: { <id>: record }, settledAt: { <id>: round } }`); anything stored overrides the default record of that id. */
export function storedPartsOf(text) {
  const data = text === null || text === undefined ? {} : JSON.parse(text);
  const stored = data && typeof data.parts === 'object' && data.parts ? data.parts : {};
  const settledAt = Object.fromEntries(
    Object.entries(data?.settledAt && typeof data.settledAt === 'object' ? data.settledAt : {}).filter(([, n]) =>
      Number.isInteger(n),
    ),
  );

  return { parts: stored, settledAt };
}

/** The records of a product: defaults first, stored records (ids from `parts.json`) laid over or added; each with `usedBy` derived from `page`. */
export function partRecordsOf(stored, page) {
  const byId = new Map(DEFAULT_PARTS.map((part) => [part.id, { ...part, inherited: true, planned: [] }]));
  for (const [id, value] of Object.entries(stored?.parts ?? {})) {
    byId.set(id, recordOf({ ...value, id }, byId.get(id)));
  }

  return [...byId.values()].map((record) => ({ ...record, usedBy: usedByOf(page, record.id) }));
}

const storedRecordOf = (record) => {
  const kept = { ...record };
  delete kept.usedBy;

  return kept;
};

const PART_ROUND_FILE = /^round-([1-9]\d*)\.json$/;

export const partRoundsFolderOf = (partId) => `parts/${partId}`;

/** The round number of a part round file name such as `round-2.json`, else null. */
export const partRoundNumberOf = (file) => {
  const match = PART_ROUND_FILE.exec(file);

  const number = match ? Number(match[1]) : null;

  return Number.isSafeInteger(number) ? number : null;
};

export const partRoundFileOf = (partId, number) => `parts/${partId}/round-${number}.json`;

/** Parses one round of a part's alternatives (2 to 4, one recommended); `record` is the part's record. */
export function partRoundOf(text, { partId, number, record }) {
  if (!record) throw new Error(`Teil "${partId}" gibt es nicht`);
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.alternatives) || data.alternatives.length < 2 || data.alternatives.length > 4) {
    throw new Error('"alternatives" braucht zwei bis vier Alternativen');
  }
  const alternatives = data.alternatives.map((alternative, index) => {
    const where = `Alternative ${index + 1}`;
    if (!alternative || !isText(alternative.id) || !isText(alternative.name)) {
      throw new Error(`${where} braucht "id" und "name"`);
    }
    if (!isText(alternative.why)) throw new Error(`${where} ("${alternative.id}") braucht "why"`);

    return {
      id: alternative.id.trim(),
      name: alternative.name.trim(),
      why: alternative.why.trim(),
      recommended: alternative.recommended === true,
      appearance: appearanceOf(record.kind, alternative.appearance, `${where} ("${alternative.id}")`),
    };
  });
  if (new Set(alternatives.map((alternative) => alternative.id)).size !== alternatives.length) {
    throw new Error('Jede Alternative braucht eine eigene "id"');
  }
  if (alternatives.filter((alternative) => alternative.recommended).length !== 1) {
    throw new Error('Genau eine Alternative braucht "recommended": true');
  }

  return {
    partId,
    kind: record.kind,
    number,
    note: isText(data.note) ? data.note.trim() : '',
    replies: repliesOf(data.replies),
    alternatives,
  };
}

/** The `parts.json` text after adopting `alternative` for `partId` (round `newest` settled): the record's appearance changes, it counts as overridden. */
export function partsWithAlternativeOf(text, { partId, alternative, newest, page }) {
  const stored = storedPartsOf(text);
  const record = partRecordsOf(stored, page).find((candidate) => candidate.id === partId);
  if (!record) throw new Error(`Teil "${partId}" gibt es nicht`);
  const kept = storedRecordOf(record);
  const next = {
    parts: { ...stored.parts, [partId]: { ...kept, appearance: alternative.appearance, inherited: false } },
    settledAt: { ...stored.settledAt, [partId]: Math.max(newest, stored.settledAt[partId] ?? 0) },
  };

  return `${JSON.stringify(next, null, 2)}\n`;
}

/** The `parts.json` text with the reason for overriding the inherited part `partId` stored on its record. */
export function partsWithReasonOf(text, { partId, reason, page }) {
  if (!isText(reason)) throw new Error('Der Grund fehlt');
  const stored = storedPartsOf(text);
  const record = partRecordsOf(stored, page).find((candidate) => candidate.id === partId);
  if (!record) throw new Error(`Teil "${partId}" gibt es nicht`);
  const kept = storedRecordOf(record);
  const next = {
    parts: { ...stored.parts, [partId]: { ...kept, reason: reason.trim(), inherited: false } },
    settledAt: stored.settledAt,
  };

  return `${JSON.stringify(next, null, 2)}\n`;
}
