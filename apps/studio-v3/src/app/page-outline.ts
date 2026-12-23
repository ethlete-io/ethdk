/** One thing a person can point at on a drawn page: its words, and what it holds in page order. */
export type OutlineEntry = {
  name: string;
  /** The component it is a use of. */
  component?: string;
  /** The numbers of the places it stands for, among those of `component` in the section. */
  places?: number[];
  picture?: true;
  group?: 'pictures' | 'entries' | 'uses';
  loop?: string;
  /** The id of the product's image it shows. */
  image?: string;
  children?: OutlineEntry[];
};

/** What one frame shows of the page in `file`, by section id. */
export type FrameOutline = {
  file: string;
  device: 'desktop' | 'phone';
  sections: Record<string, OutlineEntry[]>;
  decorativeImages?: Record<string, string[]>;
};

/** The outlines of the drawn pages, by page file and device. */
export type PageOutlines = Readonly<Record<string, Partial<Record<FrameOutline['device'], FrameOutline>>>>;

export type OutlineRow = {
  value: string;
  label: string;
  component?: string;
  places?: number[];
  image?: string;
  /** How many uses of `component` the row holds. */
  count?: number;
  folded?: true;
  children: OutlineRow[];
};

const OUTLINE_VALUE_PREFIX = 'aufbau:';

/** A row with more entries than this in it starts folded, and so does everything in it. */
const MANY = 8;

const PICTURE_NAME = 'Bild';

export const withFrameOutline = (outlines: PageOutlines, frame: FrameOutline): PageOutlines => ({
  ...outlines,
  [frame.file]: { ...outlines[frame.file], [frame.device]: frame },
});

const identityOf = ({ name, component, image, group, loop }: OutlineEntry) =>
  group === 'pictures'
    ? `bilder:${loop ?? ''}`
    : group === 'uses'
      ? `mehrmals:${component ?? ''}`
      : `${component ?? ''}|${image ?? ''}|${name}`;

/** Each entry with an identity unique among its siblings: equal ones are counted. */
const identified = (entries: readonly OutlineEntry[]) => {
  const counts = new Map<string, number>();

  return entries.map((entry) => {
    const identity = identityOf(entry);
    const count = (counts.get(identity) ?? 0) + 1;
    counts.set(identity, count);

    return { id: `${identity}|${count}`, entry };
  });
};

/** What the page in `file` shows in section `id` on `device`. */
export const sectionOutlineOf = (
  outlines: PageOutlines,
  { file, id, device }: { file: string | undefined; id: string; device: FrameOutline['device'] },
) => (file === undefined ? undefined : outlines[file]?.[device]?.sections[id]) ?? [];

export const sectionDecorativeImagesOf = (
  outlines: PageOutlines,
  { file, id }: { file: string | undefined; id: string },
) => {
  const drawn = file === undefined ? undefined : outlines[file];

  return new Set([...(drawn?.desktop?.decorativeImages?.[id] ?? []), ...(drawn?.phone?.decorativeImages?.[id] ?? [])]);
};

const imagesIn = (entries: readonly OutlineEntry[]): string[] =>
  entries.flatMap(({ image, children }) => [...(image ? [image] : []), ...imagesIn(children ?? [])]);

/** `entries` and each of `images` that none of `drawn` shows, several of them in one picture row. */
export const withUndrawnImages = (
  entries: readonly OutlineEntry[],
  {
    images,
    drawn = entries,
    decorativeImages,
  }: {
    images: readonly { id: string; label: string }[];
    drawn?: readonly OutlineEntry[];
    decorativeImages?: ReadonlySet<string>;
  },
): OutlineEntry[] => {
  const shown = new Set(imagesIn(drawn));

  const undrawn = images
    .filter(({ id }) => !shown.has(id) && !decorativeImages?.has(id))
    .map(({ id, label }) => ({ name: label, picture: true as const, image: id }));

  return [
    ...entries,
    ...(undrawn.length > 1 ? [{ name: '', group: 'pictures' as const, children: undrawn }] : undrawn),
  ];
};

const wordsIn = (entry: OutlineEntry): string =>
  entry.name || (entry.children ?? []).map(wordsIn).find((words) => words) || '';

const entryLabelOf = ({ name, picture, group, children }: OutlineEntry) => {
  const count = children?.length ?? 0;
  if (group === 'pictures' && count) return `${count} ${count === 1 ? 'Bild' : 'Bilder'}`;

  return name || (picture ? PICTURE_NAME : '');
};

type ComponentNames = ReadonlyMap<string, string>;

const componentNameOf = ({ component }: OutlineEntry, names: ComponentNames) =>
  component === undefined ? undefined : names.get(component);

/** `entries` with what stands in a nameless box in the place of the box. */
const withoutBoxes = (entries: readonly OutlineEntry[], names: ComponentNames): OutlineEntry[] =>
  entries.flatMap((entry) =>
    componentNameOf(entry, names) || (entry.group !== 'entries' && entryLabelOf(entry))
      ? [entry]
      : withoutBoxes(entry.children ?? [], names),
  );

/** `entries` with the uses of one component that follow each other as one entry that holds them. */
const withRepeats = (entries: readonly OutlineEntry[], names: ComponentNames) => {
  const runs: OutlineEntry[][] = [];
  for (const entry of entries) {
    const run = runs.at(-1);
    if (run && componentNameOf(entry, names) && run[0]?.component === entry.component) run.push(entry);
    else runs.push([entry]);
  }

  return runs.flatMap((run): OutlineEntry[] =>
    run.length > 1 ? [{ name: '', group: 'uses', component: run[0]?.component, children: run }] : run,
  );
};

/** The tree rows of `entries` under the row `parent`; `names` are the component names by id. */
export const outlineRowsOf = (
  entries: readonly OutlineEntry[],
  { parent, names }: { parent: string; names: ComponentNames },
): OutlineRow[] => {
  const root = parent.startsWith(OUTLINE_VALUE_PREFIX) ? parent : `${OUTLINE_VALUE_PREFIX}${parent}`;

  return identified(withRepeats(withoutBoxes(entries, names), names)).map(({ id, entry }): OutlineRow => {
    const value = `${root}>${id}`;
    const named = componentNameOf(entry, names);
    if (named) {
      const uses = entry.group === 'uses' ? (entry.children ?? []) : [];

      return {
        value,
        label: named,
        component: entry.component,
        ...(entry.places && { places: entry.places }),
        ...(uses.length && { count: uses.length }),
        children: identified(uses).map(({ id, entry: use }) => ({
          value: `${value}>${id}`,
          label: wordsIn(use) || named,
          component: use.component,
          ...(use.places && { places: use.places }),
          children: [],
        })),
      };
    }
    const label = entryLabelOf(entry);
    const inner = withoutBoxes(entry.children ?? [], names);
    const [only, ...others] = inner;
    const isRepeated =
      !entry.group &&
      !!only?.name &&
      !others.length &&
      !only.children &&
      !only.component &&
      !only.image &&
      label.includes(only.name);

    return {
      value,
      label,
      ...(entry.image ? { image: entry.image } : {}),
      ...(entry.group === 'pictures' && { folded: true as const }),
      children: isRepeated ? [] : outlineRowsOf(inner, { parent: value, names }),
    };
  });
};

type Nested = { value: string; children: readonly Nested[]; folded?: true };

const sizeOf = (rows: readonly Nested[]): number =>
  rows.reduce((sum, { children, folded }) => sum + 1 + (folded ? 0 : sizeOf(children)), 0);

/** The rows that start open under a row that holds `rows`, itself included. */
export const openedRowsOf = ({ value, children, folded }: Nested): string[] =>
  !folded && children.length && sizeOf(children) <= MANY ? [value, ...children.flatMap(openedRowsOf)] : [];

/** The tree value of the „Aufbau“ list under page `pageId`. */
export const outlineNodeValueOf = (pageId: string) => `${OUTLINE_VALUE_PREFIX}${pageId}`;

export const isOutlineValue = (value: string) => value.startsWith(OUTLINE_VALUE_PREFIX);

const wayToRow = (rows: readonly OutlineRow[], isIt: (row: OutlineRow) => boolean): OutlineRow[] => {
  for (const row of rows) {
    if (isIt(row)) return [row];
    const below = wayToRow(row.children, isIt);
    if (below.length) return [row, ...below];
  }

  return [];
};

/** The rows down to the selected one: the row with `value`, or else the one that shows `image`. */
export const outlineSelectionWayOf = (
  rows: readonly OutlineRow[],
  { value, image }: { value: string; image?: string },
) => {
  const way = wayToRow(rows, (row) => row.value === value);

  return way.length || !image ? way : wayToRow(rows, (row) => row.image === image);
};

/** The row of `rows` or below it with the tree value `value`. */
export const outlineRowIn = (rows: readonly OutlineRow[], value: string): OutlineRow | null => {
  for (const row of rows) {
    const found = row.value === value ? row : outlineRowIn(row.children, value);
    if (found) return found;
  }

  return null;
};

/** The rows from the outermost one of `rows` down to the one of the component place `place`; empty when none has it. */
export const outlineWayTo = (rows: readonly OutlineRow[], place: { id: string; at: number }): OutlineRow[] => {
  for (const row of rows) {
    if (row.component === place.id && row.places?.includes(place.at)) return [row];
    const way = outlineWayTo(row.children, place);
    if (way.length) return [row, ...way];
  }

  return [];
};
