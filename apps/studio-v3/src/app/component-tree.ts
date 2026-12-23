// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { StartState } from './studio-bridge';

type PageEntry = Pick<StartState['pages'][number], 'id' | 'name' | 'page'>;

type Place = { pageId: string; section: string };

/** One row of „Komponenten“: a component of the product, or an SDK part with its first place on each page. */
export type ComponentTreeRow = {
  value: string;
  label: string;
  note?: string;
  pages: string[];
  only?: 'phone' | 'desktop';
  component?: string;
  places?: Place[];
  /** The values of the rows around it, the outermost first. */
  around: string[];
  children: ComponentTreeRow[];
};

const COMPONENT_ROW_PREFIX = 'komponente:';
const SDK_ROW_PREFIX = 'sdk-teil:';

const valueOf = (path: readonly string[]) => `${COMPONENT_ROW_PREFIX}${path.join('/')}`;

const byLabel = (a: ComponentTreeRow, b: ComponentTreeRow) => a.label.localeCompare(b.label, 'de');

export const isComponentTreeValue = (value: string) =>
  value.startsWith(COMPONENT_ROW_PREFIX) || value.startsWith(SDK_ROW_PREFIX);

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
        const only = uses.every((use) => use.only === first.only) ? first.only : undefined;

        return [
          {
            value: valueOf(inner),
            label: first.name,
            ...noteOf(first.pages),
            pages: first.pages,
            ...(only ? { only } : {}),
            component: id,
            around: path.map((_, at) => valueOf(path.slice(0, at + 1))),
            children: rowsIn(id, inner),
          },
        ];
      })
      .sort(byLabel);

  const parts = new Map<string, { name: string; places: Place[] }>();
  for (const { id: pageId, page } of pages) {
    for (const { id, name, sections } of page?.sdkParts ?? []) {
      const [section] = sections;
      if (section) parts.set(id, { name, places: [...(parts.get(id)?.places ?? []), { pageId, section }] });
    }
  }
  const sdkRows = [...parts].map(([id, { name, places }]): ComponentTreeRow => {
    const usedOn = places.map(({ pageId }) => pageId);

    return {
      value: `${SDK_ROW_PREFIX}${id}`,
      label: name,
      ...noteOf(usedOn),
      pages: usedOn,
      places,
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
