import { freePageTreeOf } from './page.mjs';
import { childrenOf, freeRefsOf, freeTreeOf } from '../src/app/free-section.ts';
import { SDK_PARTS } from '../src/app/sdk-parts.ts';
import { sectionLabelOf } from '../src/app/explorer-tree.ts';
import { repliesOf } from './replies.mjs';

export const PARTS_FILE = 'parts.json';

/** The inputs a part may set per kind and their allowed values, from the SDK part registry. */
export const APPEARANCES = Object.fromEntries(
  Object.entries(SDK_PARTS).map(([kind, row]) => [
    kind,
    Object.fromEntries(Object.entries(row.inputs).map(([name, input]) => [name, input.values])),
  ]),
);

const LENGTH = /^(?:0|\d+(?:\.\d+)?(?:px|rem|em|%))$/u;
const ICON_NAME = /^[A-Za-z][\w-]*$/u;

/** The SDK variables a part round may set per kind, written as keys of `appearance`; each takes a length. */
export const APPEARANCE_VARS = Object.fromEntries(Object.entries(SDK_PARTS).map(([kind, row]) => [kind, row.vars]));

const isText = (value) => typeof value === 'string' && value.trim() !== '';

const usesOf = (sectionId, count) => Array.from({ length: count }, () => ({ sectionId }));

/** The nodes of a free page cut at its sections: per outermost `data-section` element its id and its nodes, inside the repeats that stand around it, and as `rest` what stands in no section. */
export const freeSectionBodiesOf = (nodes) => {
  const sections = [];
  const cut = (list, wrap) =>
    list.flatMap((node) => {
      const sectionId =
        node.kind === 'raw' ? node.attributes.find(([name]) => name === 'data-section')?.[1] : undefined;
      if (sectionId !== undefined) {
        sections.push({ sectionId: sectionId.trim(), nodes: [wrap(node)] });

        return [];
      }
      const inner = node.kind === 'repeat' ? (child) => wrap({ ...node, children: [child] }) : wrap;
      const children = childrenOf(node);

      return [children.length ? { ...node, children: cut(children, inner) } : node];
    });
  const rest = cut(nodes, (node) => node);

  return { sections, rest };
};

/** The bodies of a split page whose uses a board lists, `tree` giving its parsed nodes: one per section under the name the explorer shows, and one without a name for what stands in no section. */
export const splitBodiesOf = (page, tree) => {
  let cut;
  const bodies = () => (cut ??= freeSectionBodiesOf(tree()));

  return [
    ...page.sections.map((section) => ({
      id: section.id,
      name: sectionLabelOf(page, section),
      tree: () =>
        bodies()
          .sections.filter(({ sectionId }) => sectionId === section.id)
          .flatMap(({ nodes }) => nodes),
    })),
    { id: '', name: '', tree: () => bodies().rest },
  ];
};

/** Where each part is used on the live page, one `{ sectionId }` per occurrence; a dropped or replaced section drops out by itself. */
export const usedByOf = (page, partId, data) =>
  page?.free
    ? freeSectionBodiesOf(freePageTreeOf(page.free.html ?? '')).sections.flatMap(({ sectionId, nodes }) =>
        usesOf(sectionId, freeRefsOf(nodes, data).parts[partId] ?? 0),
      )
    : (page?.sections ?? []).flatMap((section) =>
        usesOf(section.id, freeRefsOf(freeTreeOf(section.html), data).parts[partId] ?? 0),
      );

/** Where each part is used across `pages` (each `{ id, page }`), one `{ pageId, sectionId }` per occurrence: a part reused on two pages counts on both. */
export const usedOnOf = (pages, partId, data) =>
  pages.flatMap(({ id, page }) => usedByOf(page, partId, data).map((use) => ({ pageId: id, ...use })));

const valuesOf = (input) =>
  `${input.values.map((value) => (input.about?.[value] ? `${value} (${input.about[value]})` : value)).join(', ')}; Standard ${input.fallback}`;

const keysOf = (kind) => {
  const { inputs, vars } = SDK_PARTS[kind];
  const named = Object.entries(inputs).map(([name, input]) => `"${name}": ${valuesOf(input)}`);

  return [...named, ...vars.map((name) => `"${name}": eine Länge`), '"icon": "none" oder ein Icon-Name'].join('; ');
};

export function appearanceOf(kind, value, where = 'appearance') {
  if (!Object.hasOwn(SDK_PARTS, kind))
    throw new Error(`Teil-Art "${kind}" gibt es nicht, erlaubt sind ${Object.keys(SDK_PARTS).join(', ')}`);
  if (!value || typeof value !== 'object')
    throw new Error(`${where} braucht ein Objekt; ${kind} nimmt ${keysOf(kind)}`);
  const allowed = SDK_PARTS[kind].inputs;
  const appearance = {};
  for (const [key, input] of Object.entries(allowed)) {
    if (value[key] === undefined) {
      appearance[key] = input.fallback;
      continue;
    }
    if (!input.values.includes(value[key])) {
      throw new Error(`${where}: "${key}" "${value[key]}" gibt es für ${kind} nicht, erlaubt sind ${valuesOf(input)}`);
    }
    appearance[key] = value[key];
  }
  for (const [key, setting] of Object.entries(value)) {
    if (key.startsWith('--et-')) {
      if (!APPEARANCE_VARS[kind].includes(key)) {
        throw new Error(
          `${where}: "${key}" gibt es für ${kind} nicht, erlaubt sind ${APPEARANCE_VARS[kind].join(', ') || 'keine Variablen'}`,
        );
      }
      if (typeof setting !== 'string' || !LENGTH.test(setting.trim())) {
        throw new Error(`${where}: "${key}" braucht eine Länge wie 0, 2px oder 0.8rem, nicht "${setting}"`);
      }
      appearance[key] = setting.trim();
    } else if (key === 'icon') {
      if (typeof setting !== 'string' || (setting !== 'none' && !ICON_NAME.test(setting))) {
        throw new Error(`${where}: "icon" ist "none" oder ein Icon-Name aus foundations/icons/icons.json`);
      }
      appearance[key] = setting;
    } else if (!Object.hasOwn(allowed, key)) {
      throw new Error(`${where}: "${key}" gibt es für ${kind} nicht; ${kind} nimmt ${keysOf(kind)}`);
    }
  }

  return appearance;
}

const tierOf = (kind, tier, where) => {
  if (tier === undefined) return {};
  if (tier !== 'headless' || !SDK_PARTS[kind]?.headless) {
    const kinds = Object.keys(SDK_PARTS).filter((name) => SDK_PARTS[name].headless);
    throw new Error(`${where}: "tier" ist "headless" und nur bei ${kinds.join(', ')} erlaubt`);
  }

  return { tier };
};

const recordOf = (value) => ({
  id: value.id,
  ...(isText(value.name) ? { name: value.name.trim() } : {}),
  kind: value.kind,
  ...tierOf(value.kind, value.tier, `Teil "${value.id}"`),
  appearance: appearanceOf(value.kind, value.appearance, `Teil "${value.id}"`),
  inherited: typeof value.inherited === 'boolean' ? value.inherited : true,
  ...(isText(value.reason) ? { reason: value.reason.trim() } : {}),
  planned: Array.isArray(value.planned) ? value.planned : [],
});

/** Parses `parts.json` (`{ parts: { <id>: record }, settledAt: { <id>: round } }`). */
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

/** The records of a product from `parts.json`, each with `usedBy` derived from `page` and, when `pages` (each `{ id, page }`) is given, `usedOn` across every page. `data` (rows by data set id) makes a `studio-repeat` count once per row. */
export function partRecordsOf(stored, page, pages = null, data = undefined) {
  return Object.entries(stored?.parts ?? {}).map(([id, value]) => ({
    ...recordOf({ ...value, id }),
    usedBy: usedByOf(page, id, data),
    ...(pages ? { usedOn: usedOnOf(pages, id, data) } : {}),
  }));
}

const storedRecordOf = (record) => {
  const kept = { ...record };
  delete kept.usedBy;
  delete kept.usedOn;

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
