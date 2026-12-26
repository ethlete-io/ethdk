/* eslint-disable ethlete/no-dom-query -- the page is the agent's own markup; no Angular query sees it */
import { FrameOutline, OutlineEntry } from '../app/page-outline';
import { TemplatePlace, templatePlacesIn } from './component-rows';
import { openerIdOf } from './frame-press';
import { freeSectionIdOf } from './free-page-frame';
import { inspectOutlineOf, inspectThingOf, isDrawn, outlineElementAt } from './page-outline-dom';

type Placed = Omit<OutlineEntry, 'children'> & { at?: string; children?: Placed[] };
type Thing = { drawing: string; section?: string; near: string[]; way: string; entries: Placed[] };
type Condition = { drawing: string; press: readonly string[]; element: HTMLElement | null };

/** What the condition frames showed when they were last on the canvas. */
export type OpenedMemory = Map<string, { things: Thing[]; places: Set<string> }>;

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
): Placed[] =>
  entries.map(({ path, children, places: uses, set, ...entry }) => {
    const element = path && outlineElementAt(root, path);
    const at = element && places.get(element)?.place;

    return {
      ...entry,
      ...(drawing ? { drawing } : { ...(uses && { places: uses }), ...(set && { set }) }),
      ...(at && { at }),
      ...(children && { children: placedEntries(children, { root, places, drawing }) }),
    };
  });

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

/** The sections of the page in `root`, with what only its `conditions` show under the row that opens it or that it stands in. */
export const openedOutlineOf = (
  root: Element,
  {
    sections,
    conditions,
    memory,
  }: { sections: ReadonlyMap<string, Element>; conditions: Condition[]; memory: OpenedMemory },
): Pick<FrameOutline, 'sections' | 'sectionDrawings'> => {
  const places = drawnPlacesIn(root);
  const known = new Set([...places.values()].map(({ place }) => place));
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
    if (element) memory.set(drawing, thingsIn({ ...condition, element }, known));
    const shown = memory.get(drawing);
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

  return {
    sections: Object.fromEntries([...listed].map(([id, entries]) => [id, plainEntries(entries)])),
    ...(Object.keys(sectionDrawings).length && { sectionDrawings }),
  };
};
