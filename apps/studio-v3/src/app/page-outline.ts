// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { ComponentPlace } from './canvas-messages';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { FoundPlace } from './used-places';
import { looseSetOf, sharedSetOf } from './data-set-way.ts';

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
  /** The data set whose repeat drew it. */
  set?: string;
  /** The id of the product's image it shows. */
  image?: string;
  path?: number[];
  /** Where the page draws it: the same in every drawing of the page. */
  at?: string;
  /** The selector that finds only it in what is drawn. */
  selector?: string;
  /** The select id of the frames that show it, when only a condition of the page does. */
  drawing?: string;
  /** Where the templates draw the component places it stands for, when only a condition does. */
  opened?: string[];
  children?: OutlineEntry[];
};

/** What one frame shows of the page in `file`, by section id. */
export type FrameOutline = {
  file: string;
  device: 'desktop' | 'phone';
  /** The select id of the frames that show the page in a condition; absent for the page itself. */
  drawing?: string;
  sections: Record<string, OutlineEntry[]>;
  /** The select id of the frames that show a section, by the id of one that only a condition draws. */
  sectionDrawings?: Record<string, string>;
  decorativeImages?: Record<string, string[]>;
  component?: { id: string; entries: OutlineEntry[] };
  found?: FoundPlace;
};

/** The outlines of the drawn pages, by page file and device; that of a condition has a key of its own. */
export type PageOutlines = Readonly<Record<string, Partial<Record<FrameOutline['device'], FrameOutline>>>>;

export type OutlineRow = {
  value: string;
  label: string;
  component?: string;
  places?: number[];
  image?: string;
  path?: number[];
  /** Where the page draws its element. */
  at?: string;
  /** The selector that finds only its element in what is drawn. */
  selector?: string;
  /** How many uses of `component` the row holds. */
  count?: number;
  /** The data set of the repeat the row stands for. */
  set?: string;
  /** The data set the row is one entry of. */
  entryOf?: string;
  /** The select id of the frames that show it, when only a condition of the page does. */
  drawing?: string;
  /** Where the templates draw the component places it stands for, when only a condition does. */
  opened?: string[];
  children: OutlineRow[];
};

const OUTLINE_VALUE_PREFIX = 'aufbau:';
const COMPONENT_OUTLINE_PREFIX = `${OUTLINE_VALUE_PREFIX}komponente/`;

/** A row with more entries than this in it starts folded, and so does everything in it. */
const MANY = 8;

const PICTURE_NAME = 'Bild';

export const componentOutlineNodeValueOf = (file: string, id: string) =>
  `${COMPONENT_OUTLINE_PREFIX}${JSON.stringify([file, id])}`;

export const withFrameOutline = (outlines: PageOutlines, frame: FrameOutline): PageOutlines => {
  const key = frame.component
    ? componentOutlineNodeValueOf(frame.file, frame.component.id)
    : frame.drawing
      ? JSON.stringify([frame.file, frame.drawing])
      : frame.file;

  return { ...outlines, [key]: { ...outlines[key], [frame.device]: frame } };
};

export const componentOutlineOf = (
  outlines: PageOutlines,
  { file, id, device }: { file: string; id: string; device: FrameOutline['device'] },
) => outlines[componentOutlineNodeValueOf(file, id)]?.[device]?.component?.entries ?? [];

/** Whether the canvas has told what the component shows on `device`. */
export const isComponentOutlined = (
  outlines: PageOutlines,
  { file, id, device }: { file: string; id: string; device: FrameOutline['device'] },
) => !!outlines[componentOutlineNodeValueOf(file, id)]?.[device];

const identityOf = ({ name, component, image, group, loop, drawing }: OutlineEntry) =>
  (drawing ? `${drawing}|` : '') +
  (group === 'pictures'
    ? `bilder:${loop ?? ''}`
    : group === 'uses'
      ? `mehrmals:${component ?? ''}`
      : `${component ?? ''}|${image ?? ''}|${name}`);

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
      : withoutBoxes(entry.children ?? [], names).map((inner) =>
          entry.set && !inner.set ? { ...inner, set: entry.set } : inner,
        ),
  );

/** `entries` with the uses of one component that follow each other as one entry that holds them. */
const withRepeats = (entries: readonly OutlineEntry[], names: ComponentNames) => {
  const runs: OutlineEntry[][] = [];
  for (const entry of entries) {
    const run = runs.at(-1);
    if (
      run &&
      componentNameOf(entry, names) &&
      run[0]?.component === entry.component &&
      run[0]?.drawing === entry.drawing
    )
      run.push(entry);
    else runs.push([entry]);
  }

  return runs.flatMap((run): OutlineEntry[] =>
    run.length > 1
      ? [{ name: '', group: 'uses', component: run[0]?.component, drawing: run[0]?.drawing, children: run }]
      : run,
  );
};

/** The outermost of `entries` and what they hold that only a condition shows. */
const openedIn = (entries: readonly OutlineEntry[]): OutlineEntry[] =>
  entries.flatMap((entry) => (entry.drawing ? [entry] : openedIn(entry.children ?? [])));

/** An element and, once known, its row, whose component unfolds. */
export type UnfoldedElement = { at: string; value?: string };

const holdsElement = (entries: readonly OutlineEntry[], at: string): boolean =>
  entries.some((entry) => entry.at === at || holdsElement(entry.children ?? [], at));

/** The tree rows of `entries` under the row `parent`; `names` are the component names by id. A component is a leaf unless `inside`, or unless it holds the element `unfolded`. */
export const outlineRowsOf = (
  entries: readonly OutlineEntry[],
  {
    parent,
    names,
    inside = false,
    unfolded,
  }: { parent: string; names: ComponentNames; inside?: boolean; unfolded?: UnfoldedElement },
): OutlineRow[] => {
  const insideOf = (use: OutlineEntry, value: string) => {
    const held = use.children ?? [];
    const isOpen =
      inside || (!!unfolded && (holdsElement(held, unfolded.at) || !!unfolded.value?.startsWith(`${value}>`)));

    return outlineRowsOf(isOpen ? held : use.drawing ? [] : openedIn(held), { parent: value, names, inside, unfolded });
  };
  const root = parent.startsWith(OUTLINE_VALUE_PREFIX) ? parent : `${OUTLINE_VALUE_PREFIX}${parent}`;
  const rowValue = (above: string, id: string) =>
    `${above}>${root.startsWith(COMPONENT_OUTLINE_PREFIX) ? id.replaceAll('%', '%25').replaceAll('>', '%3E') : id}`;

  return identified(withRepeats(withoutBoxes(entries, names), names)).map(({ id, entry }): OutlineRow => {
    const value = rowValue(root, id);
    const named = componentNameOf(entry, names);
    if (named) {
      const uses = entry.group === 'uses' ? (entry.children ?? []) : [];
      const set = uses.length ? sharedSetOf(uses) : entry.set;

      return {
        value,
        label: named,
        component: entry.component,
        ...(entry.places && { places: entry.places }),
        ...(entry.path && { path: entry.path }),
        ...(entry.at && { at: entry.at }),
        ...(entry.selector && { selector: entry.selector }),
        ...(uses.length && { count: uses.length }),
        ...(set && { set }),
        ...(entry.drawing && { drawing: entry.drawing }),
        ...(entry.opened && { opened: entry.opened }),
        children: uses.length
          ? identified(uses).map(({ id, entry: use }) => ({
              value: rowValue(value, id),
              label: wordsIn(use) || named,
              component: use.component,
              ...(use.places && { places: use.places }),
              ...(use.path && { path: use.path }),
              ...(use.at && { at: use.at }),
              ...(use.selector && { selector: use.selector }),
              ...(use.drawing && { drawing: use.drawing }),
              ...(use.opened && { opened: use.opened }),
              children: insideOf(use, rowValue(value, id)),
            }))
          : insideOf(entry, value),
      };
    }
    const label = entryLabelOf(entry);
    const inner = entry.path && entry.component && !inside ? [] : withoutBoxes(entry.children ?? [], names);
    const [only, ...others] = inner;
    const isRepeated =
      !entry.group &&
      !!only?.name &&
      !others.length &&
      !only.children &&
      !(only.drawing && !entry.drawing) &&
      !only.component &&
      !only.image &&
      label.includes(only.name);

    const children = isRepeated ? [] : outlineRowsOf(inner, { parent: value, names, inside, unfolded });
    const isPictures = entry.group === 'pictures';
    const set = isPictures ? sharedSetOf(entry.children ?? []) : looseSetOf(children.filter(({ drawing }) => !drawing));

    return {
      value,
      label,
      ...(entry.image ? { image: entry.image } : {}),
      ...(entry.path && { path: entry.path }),
      ...(entry.at && { at: entry.at }),
      ...(entry.selector && { selector: entry.selector }),
      ...(set && { set }),
      ...(!isPictures && entry.set && { entryOf: entry.set }),
      ...(entry.drawing && { drawing: entry.drawing }),
      children,
    };
  });
};

const placedIn = (rows: readonly OutlineRow[]): { path: number[]; name: string; isComponent: boolean }[] =>
  rows.flatMap(({ path, label, component, children }) => [
    ...(path && label ? [{ path, name: label, isComponent: !!component }] : []),
    ...placedIn(children),
  ]);

/** The elements of `entries` that have a row in „Aufbau“, also those inside a component, with the label of the row. */
export const namedElementsOf = (entries: readonly OutlineEntry[], names: ComponentNames) =>
  placedIn(outlineRowsOf(entries, { parent: '', names, inside: true }));

/** `entries` without what only a condition outside `drawings` shows. */
export const withDrawingsOf = (entries: readonly OutlineEntry[], drawings: ReadonlySet<string>): OutlineEntry[] =>
  entries.flatMap((entry) =>
    entry.drawing && !drawings.has(entry.drawing)
      ? []
      : [{ ...entry, ...(entry.children && { children: withDrawingsOf(entry.children, drawings) }) }],
  );

type Nested = { value: string; children: readonly Nested[] };

const sizeOf = (rows: readonly Nested[]): number => rows.reduce((sum, { children }) => sum + 1 + sizeOf(children), 0);

/** The rows that start open under a row that holds `rows`, itself included. */
export const openedRowsOf = ({ value, children }: Nested): string[] =>
  children.length && sizeOf(children) <= MANY ? [value, ...children.flatMap(openedRowsOf)] : [];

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

/** Where a row stood when it was marked: the tree values down to it, and the names of it and of the rows beside it. */
export type StoodRow = { values: readonly string[]; name: string; beside: readonly string[] };

const nameUnder = (value: string, parent: string | undefined) => uncountedOf(value).slice(parent?.length ?? 0);

export const stoodRowOf = (rows: readonly OutlineRow[], way: readonly OutlineRow[]): StoodRow | undefined => {
  const row = way.at(-1);
  const parent = way.at(-2);

  return (
    row && {
      values: way.map(({ value }) => value),
      name: nameUnder(row.value, parent?.value),
      beside: (parent?.children ?? rows).map(({ value }) => nameUnder(value, parent?.value)),
    }
  );
};

/** A place in a template counts the elements before it: after an edit it may name what stood beside the marked one. */
const isOther = (way: readonly OutlineRow[], { name, beside }: StoodRow) => {
  const now = nameUnder(way.at(-1)?.value ?? '', way.at(-2)?.value);

  return now !== name && beside.includes(now);
};

const inspectedWayOf = (
  rows: readonly OutlineRow[],
  { inspected, stood }: { inspected: readonly string[]; stood?: StoodRow },
) => {
  const ways = inspected.map((at) => outlineWayToElement(rows, at));
  const [own = []] = ways;
  if (!stood) return ways.find(({ length }) => length) ?? [];
  if (own.length && !isOther(own, stood)) return own;

  return (
    [...stood.values]
      .reverse()
      .map((value) => wayToRow(rows, (row) => row.value === value))
      .find(({ length }) => length) ?? []
  );
};

/** The names of a way as one line; a name that repeats the one before it adds nothing. */
export const wayLineOf = (names: readonly (string | null | undefined)[]) =>
  names.reduce<string[]>((line, name) => (!name || name === line.at(-1) ? line : [...line, name]), []).join(' › ');

const componentLinesOf = (rows: readonly OutlineRow[], around: readonly string[] = []): string[] =>
  rows.flatMap(({ component, label, children }) => {
    const names = component ? [...around, label] : around;

    return [...(component ? [wayLineOf(names)] : []), ...componentLinesOf(children, names)];
  });

/** The selector of the component use at the end of `way`, when its names do not say which use of `rows` it is; else null. */
export const alikeUseSelectorOf = (rows: readonly OutlineRow[], way: readonly OutlineRow[]) => {
  const uses = way.filter(({ component }) => component);
  const lines = componentLinesOf(rows);
  const isAlike = uses.some(({ count }, index) => {
    const line = wayLineOf(uses.slice(0, index + 1).map(({ label }) => label));

    return !count && lines.filter((one) => one === line).length > 1;
  });

  return (isAlike && uses.at(-1)?.selector) || null;
};

/** The component places on the way down to a row, the outermost first. */
export const placesOnWay = (way: readonly OutlineRow[]): ComponentPlace[] =>
  way.flatMap(({ component: id, count, places: [at] = [], opened: [opened] = [] }) => {
    if (!id || count) return [];
    if (opened) return [{ id, at: at ?? 0, opened }];

    return at === undefined ? [] : [{ id, at }];
  });

/** The rows down to the selected one: the row with `value`, or else that of the element `inspected` or of what it stands in, or the one that shows `image` or the repeat of the data set `set`. */
export const outlineSelectionWayOf = (
  rows: readonly OutlineRow[],
  {
    value,
    image,
    set,
    inspected,
    stood,
  }: { value: string; image?: string; set?: string; inspected?: readonly string[]; stood?: StoodRow },
) => {
  if (inspected) return inspectedWayOf(rows, { inspected, stood });
  const way = wayToRow(rows, (row) => row.value === value);
  if (way.length || (!image && !set)) return way;

  return wayToRow(rows, (row) => (set ? row.set === set : row.image === image));
};

/** The row of `rows` or below it with the tree value `value`. */
export const outlineRowIn = (rows: readonly OutlineRow[], value: string): OutlineRow | null => {
  for (const row of rows) {
    const found = row.value === value ? row : outlineRowIn(row.children, value);
    if (found) return found;
  }

  return null;
};

/** The rows down to the one of the element at `at`; empty when none has it, or more than one. */
export const outlineWayToElement = (rows: readonly OutlineRow[], at: string): OutlineRow[] => {
  const countOf = (all: readonly OutlineRow[]): number =>
    all.reduce((sum, row) => sum + (row.at === at ? 1 : 0) + countOf(row.children), 0);

  return countOf(rows) === 1 ? wayToRow(rows, (row) => row.at === at) : [];
};

const uncountedOf = (value: string) => value.slice(0, value.lastIndexOf('|'));

const alikeIn = (rows: readonly OutlineRow[], value: string) =>
  rows.filter((row) => uncountedOf(row.value) === uncountedOf(value)).length;

export const hasAlikeOnWay = (rows: readonly OutlineRow[], way: readonly OutlineRow[]) =>
  way.some(({ value }, index) => alikeIn(way[index - 1]?.children ?? rows, value) > 1);

type DrawnRows = { parent: string; rows: readonly OutlineRow[] };

/** The row of `to`, another drawing of the same thing, for the row `value` of `from`; null when it may be none of its rows, or more than one. */
export const outlineTwinOf = (value: string, { from, to }: { from: DrawnRows; to: DrawnRows }): OutlineRow | null => {
  const twinValueOf = (one: string) => `${to.parent}${one.slice(from.parent.length)}`;
  let siblings = from.rows;
  let others = to.rows;
  let twin: OutlineRow | null = null;
  for (const row of wayToRow(from.rows, (one) => one.value === value)) {
    const twinValue = twinValueOf(row.value);
    const isClear = alikeIn(siblings, row.value) === alikeIn(others, twinValue);
    twin = (isClear && others.find((one) => one.value === twinValue)) || null;
    if (!twin) return null;
    siblings = row.children;
    others = twin.children;
  }

  return twin;
};

/** The rows from the outermost one of `rows` down to the one of the component place `place`; empty when none has it. */
export const outlineWayTo = (rows: readonly OutlineRow[], place: ComponentPlace): OutlineRow[] => {
  for (const row of rows) {
    const isIt = place.opened ? row.opened?.includes(place.opened) : row.places?.includes(place.at);
    if (row.component === place.id && isIt) return [row];
    const way = outlineWayTo(row.children, place);
    if (way.length) return [row, ...way];
  }

  return [];
};
