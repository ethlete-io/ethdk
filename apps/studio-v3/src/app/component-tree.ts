// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { ComponentPlace, ComponentPlaceGroup, SdkPartPlace, StartState } from './studio-bridge';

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

const valueOf = (path: readonly string[]) => `${COMPONENT_ROW_PREFIX}${path.join('/')}`;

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

/** The components of all pages, nested by what stands in what, then the SDK parts the pages use. */
export const componentTreeOf = (pages: readonly PageEntry[]): ComponentTreeRow[] => {
  const placed = pages.flatMap(({ page }) => page?.components ?? []);
  const byId = new Map(placed.map((one) => [one.id, placed.filter(({ id }) => id === one.id)]));
  const noteOf = (ids: readonly string[]) => {
    if (pages.length < 2) return {};
    const note = ids.length > 1 ? `${ids.length} Seiten` : pages.find(({ id }) => id === ids[0])?.name;

    return note ? { note } : {};
  };
  const rowsIn = (parent: string | null, path: readonly string[]): ComponentTreeRow[] =>
    [...byId]
      .filter(([id, uses]) =>
        parent === null
          ? uses.some(({ isPlaced }) => isPlaced)
          : !path.includes(id) && uses.some(({ within }) => within.includes(parent)),
      )
      .flatMap(([id, uses]) => {
        const [first] = uses;
        if (!first) return [];
        const inner = [...path, id];

        return [
          {
            value: valueOf(inner),
            label: first.name,
            ...noteOf(first.pages),
            pages: first.pages,
            component: id,
            around: path.map((_, at) => valueOf(path.slice(0, at + 1))),
            children: rowsIn(id, inner),
          },
        ];
      })
      .sort(byLabel);

  const parts = new Map<string, { name: string; places: Place[] }>();
  for (const { id: pageId, page } of pages) {
    for (const { id, name, places } of page?.sdkParts ?? []) {
      const part = parts.get(id) ?? { name, places: [] };
      for (const place of places) part.places.push({ ...place, pageId });
      parts.set(id, part);
    }
  }
  const sdkRows = [...parts].map(([id, { name, places }]): ComponentTreeRow => {
    const usedOn = [...new Set(places.map(({ pageId }) => pageId))];

    return {
      value: `${SDK_ROW_PREFIX}${id}`,
      label: name,
      ...noteOf(usedOn),
      pages: usedOn,
      places,
      uses: usesOf(places),
      around: [],
      children: [],
    };
  });

  return [...rowsIn(null, []), ...sdkRows.sort(byLabel)];
};

export const flatComponentRowsOf = (rows: readonly ComponentTreeRow[]): ComponentTreeRow[] =>
  rows.flatMap((row) => [row, ...flatComponentRowsOf(row.children)]);

/** The rows of component `id`, the least nested first. */
export const placesOfComponent = (rows: readonly ComponentTreeRow[], id: string) =>
  rows.filter(({ component }) => component === id).sort((a, b) => a.around.length - b.around.length);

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

export type OpenComponent = { kind: 'product' | 'sdk'; id: string };

export type UsedRow = {
  pageId: string;
  section: string;
  pageName: string;
  sectionName: string;
  count: number | null;
  places: ComponentPlace[];
};

export const usedRowsOf = (pages: readonly PageEntry[], { kind, id }: OpenComponent): UsedRow[] =>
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
