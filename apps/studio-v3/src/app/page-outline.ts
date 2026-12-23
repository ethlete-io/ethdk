/** One thing a person can point at on a drawn page: its words, and what it holds in page order. */
export type OutlineEntry = {
  name: string;
  /** The component it is a use of. */
  component?: string;
  /** The numbers of the places it stands for, among those of `component` in the section. */
  places?: number[];
  picture?: true;
  group?: 'pictures' | 'entries';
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
  folded?: true;
  children: OutlineRow[];
};

const OUTLINE_VALUE_PREFIX = 'aufbau:';

/** A row with more entries than this in it starts folded, and so does everything in it. */
const MANY = 8;

const PICTURE_NAME = 'Bild';
const NAMELESS_NAME = 'Feld';

export const withFrameOutline = (outlines: PageOutlines, frame: FrameOutline): PageOutlines => ({
  ...outlines,
  [frame.file]: { ...outlines[frame.file], [frame.device]: frame },
});

const identityOf = ({ name, component, image, group, loop }: OutlineEntry) =>
  group === 'pictures' ? `bilder:${loop ?? ''}` : `${component ?? ''}|${image ?? ''}|${name}`;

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

const allIdentitiesOf = (entries: readonly OutlineEntry[]): string[] =>
  entries.flatMap((entry) => [identityOf(entry), ...allIdentitiesOf(entry.children ?? [])]);

const withoutKnown = (entry: OutlineEntry, known: ReadonlySet<string>): OutlineEntry | null => {
  const children = (entry.children ?? []).flatMap((child) => withoutKnown(child, known) ?? []);
  if (!children.length) return known.has(identityOf(entry)) || entry.children?.length ? null : entry;

  return { ...entry, children };
};

const unionWithin = (
  first: readonly OutlineEntry[],
  { second, known }: { second: readonly OutlineEntry[]; known: ReadonlySet<string> },
): OutlineEntry[] => {
  const merged = identified(first);
  const later = identified(second);
  later.forEach(({ id, entry }, at) => {
    const same = merged.find((one) => one.id === id);
    if (same) {
      const children = unionWithin(same.entry.children ?? [], { second: entry.children ?? [], known });
      if (children.length) same.entry = { ...same.entry, children };

      return;
    }
    const added = withoutKnown(entry, known);
    if (!added) return;
    const before = later
      .slice(0, at)
      .reverse()
      .find((one) => merged.some((candidate) => candidate.id === one.id));
    merged.splice(before ? merged.findIndex((one) => one.id === before.id) + 1 : 0, 0, { id, entry: added });
  });

  return merged.map(({ entry }) => entry);
};

const usesIn = (entries: readonly OutlineEntry[]): OutlineEntry[] =>
  entries.flatMap((entry) => [...(entry.places ? [entry] : []), ...usesIn(entry.children ?? [])]);

/** `entries` with the places only `other` has, each at the equal entry with the same count. */
const withPlacesOf = (entries: OutlineEntry[], other: readonly OutlineEntry[]) => {
  const placeOf = ({ component }: OutlineEntry, at: number) => `${component}|${at}`;
  const had = new Set(usesIn(entries).flatMap((entry) => (entry.places ?? []).map((at) => placeOf(entry, at))));
  const added = new Map(
    identified(usesIn(other)).map(({ id, entry }) => [
      id,
      (entry.places ?? []).filter((at) => !had.has(placeOf(entry, at))),
    ]),
  );
  const ids = new Map(identified(usesIn(entries)).map(({ id, entry }) => [entry, id]));
  const joined = (entry: OutlineEntry): OutlineEntry => {
    const more = added.get(ids.get(entry) ?? '') ?? [];

    return {
      ...entry,
      ...(more.length && { places: [...(entry.places ?? []), ...more] }),
      ...(entry.children && { children: entry.children.map(joined) }),
    };
  };

  return [...added.values()].some(({ length }) => length) ? entries.map(joined) : entries;
};

/** One section as both devices show it, in the order of `first`: what only `second` shows follows its predecessor there. */
export const outlineUnionOf = (first: readonly OutlineEntry[], second: readonly OutlineEntry[]) =>
  withPlacesOf(unionWithin(first, { second, known: new Set(allIdentitiesOf(first)) }), second);

/** What the page in `file` shows in section `id`, on desktop and phone together. */
export const sectionOutlineOf = (outlines: PageOutlines, { file, id }: { file: string | undefined; id: string }) => {
  const drawn = file === undefined ? undefined : outlines[file];

  return outlineUnionOf(drawn?.desktop?.sections[id] ?? [], drawn?.phone?.sections[id] ?? []);
};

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
  if (name && !group) return name;
  if (group === 'pictures' && count) return `${count} ${count === 1 ? 'Bild' : 'Bilder'}`;
  if (count) return `${count} ${count === 1 ? 'Eintrag' : 'Einträge'}`;

  return picture ? PICTURE_NAME : NAMELESS_NAME;
};

/** The tree rows of `entries` under the row `parent`; `names` are the component names by id. */
export const outlineRowsOf = (
  entries: readonly OutlineEntry[],
  { parent, names }: { parent: string; names: ReadonlyMap<string, string> },
): OutlineRow[] => {
  const root = parent.startsWith(OUTLINE_VALUE_PREFIX) ? parent : `${OUTLINE_VALUE_PREFIX}${parent}`;
  const uses = entries.flatMap(({ component }) => component ?? []);

  return identified(entries).map(({ id, entry }) => {
    const value = `${root}>${id}`;
    const named = entry.component === undefined ? undefined : names.get(entry.component);
    const words = named && wordsIn(entry);
    const isShared = uses.filter((component) => component === entry.component).length > 1;
    const label = named ? (isShared && words && words !== named ? `${named} · ${words}` : named) : entryLabelOf(entry);
    const [only, ...others] = entry.children ?? [];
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
      ...(named ? { component: entry.component, ...(entry.places && { places: entry.places }) } : {}),
      ...(entry.image ? { image: entry.image } : {}),
      ...(entry.group === 'pictures' && { folded: true as const }),
      children: only && !isRepeated ? outlineRowsOf(entry.children ?? [], { parent: value, names }) : [],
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
