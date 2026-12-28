// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { ComponentPlace, ComponentPlaceGroup, PartChain, PartRef, SdkPartPlace, StartState } from './studio-state';

type PageEntry = Pick<StartState['pages'][number], 'id' | 'name' | 'page'>;

type Place = SdkPartPlace & { pageId: string };

type SdkUse = { preview: Place; places: Place[]; isResolved: boolean };
export type ComponentTreeRow = {
  value: string;
  label: string;
  note?: string;
  pages: string[];
  component?: string;
  places?: Place[];
  uses?: SdkUse[];
  /** The values of the rows around it, the outermost first. */
  around: string[];
  children: ComponentTreeRow[];
};

const COMPONENT_ROW_PREFIX = 'komponente:';
const SDK_ROW_PREFIX = 'sdk-teil:';

const valueOf = ({ kind, id }: PartRef) => (kind === 'sdk' ? SDK_ROW_PREFIX : COMPONENT_ROW_PREFIX) + id;

const byLabel = (a: ComponentTreeRow, b: ComponentTreeRow) => a.label.localeCompare(b.label, 'de');

export const sdkPartIdOf = (value: string) => value.slice(SDK_ROW_PREFIX.length);

export const isSdkRowValue = (value: string) => value.startsWith(SDK_ROW_PREFIX);

export const isComponentTreeValue = (value: string) => value.startsWith(COMPONENT_ROW_PREFIX) || isSdkRowValue(value);

const keyOfValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return ['array', value.map(keyOfValue)];
  if (value && typeof value === 'object')
    return [
      'object',
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b, 'en'))
        .map(([name, own]) => [name, keyOfValue(own)]),
    ];

  return [typeof value, value];
};

export const sdkUseOf = ({ kind, inputs, path }: SdkPartPlace) => {
  const ordered = inputs.slice().sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const settings = ordered.flatMap((input) =>
    'value' in input && !input.isDefault ? [[input.name, keyOfValue(input.value)]] : [],
  );
  const expressions = ordered.flatMap((input) => ('expression' in input ? [[input.name, input.expression]] : []));
  const isResolved = expressions.length === 0;
  const key = JSON.stringify([kind, settings, isResolved ? null : [path.at(-1), expressions]]);

  return { key, isResolved };
};

const usesOf = (places: readonly Place[]): SdkUse[] => {
  const uses = new Map<string, SdkUse>();
  for (const place of places) {
    const { key, isResolved } = sdkUseOf(place);
    const use = uses.get(key) ?? { preview: place, places: [], isResolved };
    if (use.preview.markup === undefined && place.markup !== undefined) use.preview = place;
    use.places.push(place);
    uses.set(key, use);
  }

  return [...uses.values()].sort((a, b) => b.places.length - a.places.length);
};

type PartEntry = {
  row: Omit<ComponentTreeRow, 'around' | 'children'>;
  holders: Set<string | null>;
};

const holderOf = (chain: PartChain) => {
  const holder = chain.at(-1);

  return holder ? valueOf(holder) : null;
};

const productHolderOf = (chain: PartChain) => holderOf(chain.filter(({ kind }) => kind === 'product'));

/** The components and SDK parts of all pages, each once: below the only part that holds it, else at the top. An SDK part holds no component of the product. */
export const componentTreeOf = (pages: readonly PageEntry[]): ComponentTreeRow[] => {
  const noteOf = (ids: readonly string[]) => {
    if (pages.length < 2) return {};
    const note = ids.length > 1 ? `${ids.length} Seiten` : pages.find(({ id }) => id === ids[0])?.name;

    return note ? { note } : {};
  };
  const components = new Map<string, PartEntry>();
  const parts = new Map<string, { name: string; places: Place[]; holders: PartEntry['holders'] }>();
  for (const { id: pageId, page } of pages) {
    for (const { id, name: label, pages: usedOn, chains } of page?.components ?? []) {
      const entry = components.get(id) ?? {
        row: { value: valueOf({ kind: 'product', id }), label, ...noteOf(usedOn), pages: usedOn, component: id },
        holders: new Set(),
      };
      for (const chain of chains) entry.holders.add(productHolderOf(chain));
      components.set(id, entry);
    }
    for (const { id, name, places, chains } of page?.sdkParts ?? []) {
      const part = parts.get(id) ?? { name, places: [], holders: new Set() };
      for (const place of places) part.places.push({ ...place, pageId });
      for (const chain of chains) part.holders.add(holderOf(chain));
      parts.set(id, part);
    }
  }
  const sdkParts = [...parts].map(([id, { name, places, holders }]): PartEntry => {
    const usedOn = [...new Set(places.map(({ pageId }) => pageId))];

    return {
      row: {
        value: valueOf({ kind: 'sdk', id }),
        label: name,
        ...noteOf(usedOn),
        pages: usedOn,
        places,
        uses: usesOf(places),
      },
      holders,
    };
  });
  const rowsIn = (holder: string | null, around: string[]): ComponentTreeRow[] =>
    [[...components.values()], sdkParts].flatMap((entries) =>
      entries
        .filter(({ holders }) => (holders.size === 1 ? holders.has(holder) : holder === null))
        .map(({ row }) => ({ ...row, around, children: rowsIn(row.value, [...around, row.value]) }))
        .sort(byLabel),
    );

  return rowsIn(null, []);
};

export const flatComponentRowsOf = (rows: readonly ComponentTreeRow[]): ComponentTreeRow[] =>
  rows.flatMap((row) => [row, ...flatComponentRowsOf(row.children)]);

// Each path starts at the page template. Each later template has the same basename as its directory.
export const packComponentPlaces = (places: readonly ComponentPlace[]): ComponentPlaceGroup[] => {
  const groups: ComponentPlaceGroup[] = [];
  let previous: string | undefined;
  for (const {
    section,
    path: [first, ...inner],
    count,
    only,
  } of places) {
    if (!first) continue;
    const hosts: ComponentPlaceGroup[1] = [];
    let offset = first.offset;
    for (const at of inner) {
      hosts.push([offset, at.file.slice(0, at.file.lastIndexOf('/'))]);
      offset = at.offset;
    }
    const key = JSON.stringify([section, hosts, count, only]);
    const last = groups.at(-1);
    if (last && previous === key) last[2].push(offset);
    else if (only !== null) groups.push([section, hosts, [offset], count, only]);
    else if (count !== 1) groups.push([section, hosts, [offset], count]);
    else groups.push([section, hosts, [offset]]);
    previous = key;
  }

  return groups;
};

export const componentPlacesOf = (pageId: string, groups: readonly ComponentPlaceGroup[]): ComponentPlace[] =>
  groups.flatMap(([section, hosts, offsets, count = 1, only = null]) => {
    let file = `pages/${pageId}/page.html`;
    let component: string | null = null;
    const path = hosts.map(([offset, directory]) => {
      const host = { file, offset };
      const id = directory.slice(directory.lastIndexOf('/') + 1);
      file = `${directory}/${id}.html`;
      if (directory.startsWith('components/')) component = id;

      return host;
    });

    return offsets.map((offset) => ({ section, component, path: [...path, { file, offset }], count, only }));
  });

export type UsedRow = {
  pageId: string;
  section: string;
  pageName: string;
  sectionName: string;
  count: number | null;
  places: ComponentPlace[];
};

export const usedRowsOf = (pages: readonly PageEntry[], { kind, id }: PartRef): UsedRow[] =>
  pages.flatMap(({ id: pageId, name, page }) => {
    const places =
      kind === 'product'
        ? componentPlacesOf(pageId, page?.components?.find((part) => part.id === id)?.places ?? [])
        : (page?.sdkParts?.find((part) => part.id === id)?.places ?? []);
    const sections = new Map<string, UsedRow>();
    for (const place of places) {
      const { section, count } = place;
      if (count === 0) continue;
      const row = sections.get(section);
      if (row) {
        row.count = row.count === null || count === null ? null : row.count + count;
        row.places.push(place);
      } else {
        const sectionName = page?.sections.find((one) => one.id === section)?.name ?? '';
        sections.set(section, { pageId, section, pageName: name, sectionName, count, places: [place] });
      }
    }

    return [...sections.values()];
  });
