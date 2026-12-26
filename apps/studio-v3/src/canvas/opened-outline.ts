/* eslint-disable ethlete/no-dom-query -- the page is the agent's own markup; no Angular query sees it */
import { innermostPartOf, rectHolds, shownRectOf } from '../app/canvas-layout';
import { ComponentPlace } from '../app/canvas-messages';
import { FrameOutline, OutlineEntry } from '../app/page-outline';
import { TemplatePlace, templatePlacesIn } from './component-rows';
import { openerIdOf } from './frame-press';
import { freeSectionIdOf } from './free-page-frame';
import { componentPlacesIn, inspectOutlineOf, inspectThingOf, isDrawn, outlineElementAt } from './page-outline-dom';

type Placed = Omit<OutlineEntry, 'children'> & { at?: string; children?: Placed[] };
type Thing = { drawing: string; section?: string; near: string[]; way: string; entries: Placed[] };
type Condition = { drawing: string; press: readonly string[]; element: HTMLElement | null };

/** What the condition frames showed when they were last on the canvas. */
export type OpenedMemory = Map<string, { things: Thing[]; places: Set<string> }>;

/** What the page itself shows, and the section of „Aufbau“ that lists each component only a condition shows. */
export type PageMemory = { conditions: OpenedMemory; known: ReadonlySet<string>; sectionOf: Map<string, string> };

const outermostOf = ({ place }: TemplatePlace) => place.slice(0, place.indexOf(')') + 1);

/** The places of what `root` shows, without the elements the canvas itself draws around a page. */
const drawnPlacesIn = (root: Element) => {
  const places = templatePlacesIn(root);
  const own = places.get(root);
  const canvas = own && outermostOf(own);

  return new Map([...places].filter(([element, place]) => outermostOf(place) !== canvas && isDrawn(element)));
};

const placedEntries = (
  entries: readonly OutlineEntry[],
  { root, places, drawing }: { root: Element; places: Map<Element, TemplatePlace>; drawing?: string },
): Placed[] => {
  const components = drawing ? componentPlacesIn(root) : [];
  const openedOf = ({ component, places: uses }: OutlineEntry) =>
    components.flatMap(({ element, id, at }) =>
      id === component && uses?.includes(at) ? (places.get(element)?.place ?? []) : [],
    );

  return entries.map((one) => {
    const { path, children, places: uses, set, ...entry } = one;
    const opened = openedOf(one);
    const element = path && outlineElementAt(root, path);
    const at = element && places.get(element)?.place;

    return {
      ...entry,
      ...(drawing
        ? { drawing, ...(opened.length && { opened }) }
        : { ...(uses && { places: uses }), ...(set && { set }) }),
      ...(at && { at }),
      ...(children && { children: placedEntries(children, { root, places, drawing }) }),
    };
  });
};

const plainEntries = (entries: readonly Placed[]): OutlineEntry[] =>
  entries.map(({ at: _at, children, ...entry }) => ({
    ...entry,
    ...(children && { children: plainEntries(children) }),
  }));

const entryAt = (entries: readonly Placed[], at: string): Placed | null => {
  for (const entry of entries) {
    const found = entryAt(entry.children ?? [], at) ?? (entry.at === at ? entry : null);
    if (found) return found;
  }

  return null;
};

const around = (element: Element | null | undefined, places: Map<Element, TemplatePlace>) => {
  const near: string[] = [];
  for (let one = element; one; one = one.parentElement) {
    const own = places.get(one);
    if (own) near.push(own.place);
  }

  return near;
};

const thingsIn = ({ drawing, press, element }: Condition & { element: HTMLElement }, known: ReadonlySet<string>) => {
  const places = drawnPlacesIn(element);
  const fresh = new Set([...places].flatMap(([one, { place }]) => (known.has(place) ? [] : [one])));
  const hasFreshAbove = (one: Element) => {
    for (let up = one.parentElement; up && up !== element; up = up.parentElement) if (fresh.has(up)) return true;

    return false;
  };
  const groups = new Map<string, Element[]>();
  for (const one of fresh) {
    if (hasFreshAbove(one)) continue;
    const sections = one.querySelectorAll('[data-section]');
    const section = freeSectionIdOf(one);
    if (!section && sections.length) {
      for (const inner of sections) groups.set(`section ${freeSectionIdOf(inner)}`, [inner]);
      continue;
    }
    const key = section
      ? `section ${section}`
      : JSON.stringify([places.get(one)?.view, one.parentElement && (places.get(one.parentElement)?.way ?? '')]);
    groups.set(key, [...(groups.get(key) ?? []), one]);
  }
  const things = [...groups.values()].flatMap((elements): Thing[] => {
    const [first] = elements;
    const own = first && places.get(first);
    if (!own) return [];
    const section = freeSectionIdOf(first) ?? undefined;
    const row = own.place.slice(0, own.place.lastIndexOf(':'));
    const shown = own.way.includes('#')
      ? elements.filter((one) => places.get(one)?.place.startsWith(`${row}:`))
      : elements;
    const opener = openerIdOf(first);
    const pressed = opener ? press.slice(0, press.indexOf(opener) + 1).reverse() : [];
    const near = [
      ...pressed.flatMap((id) => around(element.querySelector(`[id=${JSON.stringify(id)}]`), places)),
      ...around(first.parentElement, places),
    ];
    const entries = section
      ? placedEntries(inspectOutlineOf(first, first.getAttribute('data-name')?.trim()), {
          root: first,
          places,
          drawing,
        })
      : placedEntries(inspectThingOf(shown), { root: first.parentElement ?? first, places, drawing });

    return entries.length || section ? [{ drawing, ...(section && { section }), near, way: own.way, entries }] : [];
  });

  return { things, places: new Set([...places.values()].map(({ place }) => place)) };
};

const openedPlacesIn = (entries: readonly Placed[]): string[] =>
  entries.flatMap(({ opened, children }) => [...(opened ?? []), ...openedPlacesIn(children ?? [])]);

/** The component places of a condition frame under `point`, the outermost first; those that only a condition shows carry `opened`. */
export const openedPlacesAt = (
  root: Element,
  { point, inSection, memory }: { point: { x: number; y: number }; inSection: ComponentPlace[]; memory: PageMemory },
): { components: ComponentPlace[]; section: string | null } => {
  const places = templatePlacesIn(root);
  const isOpened = (place: string | undefined): place is string => !!place && !memory.known.has(place);
  const drawn = componentPlacesIn(root).filter(({ element }) => isDrawn(element));
  const over = drawn.filter(
    ({ element }) => !element.closest('[data-section]') && isOpened(places.get(element)?.place),
  );
  const hit = innermostPartOf(
    over.map(({ element }, index) => ({ partId: `${index}`, rect: shownRectOf(element as HTMLElement) })),
    point,
  );
  const top = hit === null ? undefined : over[Number(hit)]?.element;
  const sectionElement = [...root.querySelectorAll('[data-section]')].find(
    (section) => isDrawn(section) && rectHolds(section.getBoundingClientRect(), point),
  );
  const own = top
    ? over.filter(({ element }) => element.contains(top))
    : sectionElement
      ? componentPlacesIn(sectionElement).filter(({ id, at }) =>
          inSection.some((place) => place.id === id && place.at === at),
        )
      : [];
  const components = own.map(({ element, id, at }) => {
    const place = places.get(element)?.place;

    return { id, at, ...(isOpened(place) && { opened: place }) };
  });
  const listed = components.flatMap(({ opened }) => (opened && memory.sectionOf.get(opened)) || []);

  return { components, section: (top && listed.at(-1)) || null };
};

/** The sections of the page in `root`, with what only its `conditions` show under the row that opens it or that it stands in. */
export const openedOutlineOf = (
  root: Element,
  {
    sections,
    conditions,
    memory,
  }: { sections: ReadonlyMap<string, Element>; conditions: Condition[]; memory: PageMemory },
): Pick<FrameOutline, 'sections' | 'sectionDrawings'> => {
  const places = drawnPlacesIn(root);
  const known = new Set([...places.values()].map(({ place }) => place));
  memory.known = new Set(known);
  const listed = new Map(
    [...sections].map(([id, section]) => [
      id,
      placedEntries(inspectOutlineOf(section, section.getAttribute('data-name')?.trim()), { root: section, places }),
    ]),
  );
  const sectionAt = new Map([...sections].map(([id, section]) => [places.get(section)?.place, id]));
  const sectionDrawings: Record<string, string> = {};
  const loops = new Set<string>();
  for (const condition of conditions) {
    const { drawing, element } = condition;
    if (element) memory.conditions.set(drawing, thingsIn({ ...condition, element }, known));
    const shown = memory.conditions.get(drawing);
    for (const { section, near, way, entries } of shown?.things ?? []) {
      if (section) {
        if (sectionDrawings[section] || listed.get(section)?.length) continue;
        sectionDrawings[section] = drawing;
        listed.set(section, entries);
        continue;
      }
      if (way.includes('#') && loops.has(way)) continue;
      loops.add(way);
      const all = [...listed.values()];
      const holder = near
        .map((at) => all.map((list) => entryAt(list, at)).find((entry) => entry) ?? sectionAt.get(at))
        .find((found) => found !== undefined);
      if (typeof holder === 'object') holder.children = [...(holder.children ?? []), ...entries];
      else listed.set(holder ?? '', [...(listed.get(holder ?? '') ?? []), ...entries]);
    }
    for (const place of shown?.places ?? []) known.add(place);
  }
  memory.sectionOf = new Map(
    [...listed].flatMap(([id, entries]) => openedPlacesIn(entries).map((place): [string, string] => [place, id])),
  );

  return {
    sections: Object.fromEntries([...listed].map(([id, entries]) => [id, plainEntries(entries)])),
    ...(Object.keys(sectionDrawings).length && { sectionDrawings }),
  };
};
