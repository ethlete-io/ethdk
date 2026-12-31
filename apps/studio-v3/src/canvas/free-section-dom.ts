/* eslint-disable ethlete/no-dom-query -- a free page's sections are the agent's own markup; no Angular query sees its data-section elements */
import { signalElementMutations } from '@ethlete/core';
import { MarkedComponent } from '../app/canvas-messages';
import {
  clipOf,
  clipsOf,
  holderOf,
  innermostPartOf,
  rectHolds,
  shownRectOf,
  visibleRectOf,
} from '../app/canvas-layout';
import { seenBoxOf } from '../app/canvas-reveal';
import { templatePlacesIn } from './component-rows';
import { isPainted } from './open-areas-dom';
import { componentPlacesIn, isDrawn } from './page-outline-dom';
import { freeSectionIdOf, freeSectionsOf, FreeSectionsRead, LocalRect, outermostSectionsOf } from './free-page-frame';

const isShown = (element: HTMLElement) => element.getClientRects().length > 0;

const isFixed = (element: Element) => getComputedStyle(element).position === 'fixed';

type Rects = ReturnType<typeof clipsOf>;

/** A thing that still comes in counts from its first moment, so its section keeps one box on the way. */
const isClear = (element: Element, { opacity }: CSSStyleDeclaration) =>
  opacity === '0' && !element.getAnimations().some(({ playState }) => playState === 'running');

const seenRectsIn = (element: HTMLElement, within: { host: HTMLElement; clips: Map<Element | null, Rects> }): Rects => {
  const { host, clips } = within;
  const style = getComputedStyle(element);
  if (!isDrawn(element) || isClear(element, style)) return [];
  const around = clips.get(holderOf(element, style)) ?? clipsOf(element, host);
  clips.set(element, [...around, ...clipOf(element, style)]);

  return [
    ...(isPainted(element, style) ? [visibleRectOf(element.getBoundingClientRect(), around)] : []),
    ...([...element.children] as HTMLElement[]).flatMap((child) => (isFixed(child) ? [] : seenRectsIn(child, within))),
  ];
};

const SECTION_MUTATIONS: MutationObserverInit = {
  subtree: true,
  childList: true,
  attributes: true,
  attributeFilter: ['data-section', 'data-name', 'data-only'],
};

/** The section DOM of the free page in `page()` in the coordinates of `host` around it, read while `isEnabled()` holds: the outermost `data-section` elements with a valid id, as rendered. A signal read of it updates when the section markup changes; call it in an injection context. */
export const freeSectionDomOf = (
  host: HTMLElement,
  { isEnabled, page }: { isEnabled: () => boolean; page: () => HTMLElement },
) => {
  const mutations = signalElementMutations(host, SECTION_MUTATIONS);
  const isRead = () => {
    mutations();

    return isEnabled();
  };
  const sectionElementsOf = () =>
    isRead()
      ? (outermostSectionsOf(page()).filter((element) => freeSectionIdOf(element) !== null) as HTMLElement[])
      : [];
  const shownSectionElementsOf = () => sectionElementsOf().filter(isShown);
  const sectionElementOf = (id: string | null) =>
    id ? shownSectionElementsOf().find((section) => freeSectionIdOf(section) === id) : undefined;
  const localRectOf = (element: Element, shown?: ReturnType<typeof shownRectOf>): LocalRect | null => {
    const origin = host.getBoundingClientRect();
    const scale = host.offsetWidth ? origin.width / host.offsetWidth : 0;
    if (!scale) return null;
    const rect = shown ?? element.getBoundingClientRect();

    return {
      left: (rect.left - origin.left) / scale,
      top: (rect.top - origin.top) / scale,
      width: (rect.right - rect.left) / scale,
      height: (rect.bottom - rect.top) / scale,
    };
  };

  const seenSectionBoxOf = (section: HTMLElement) => {
    const own = section.getBoundingClientRect();

    return seenBoxOf(own, {
      shown: [visibleRectOf(own, clipsOf(section, host)), ...seenRectsIn(section, { host, clips: new Map() })],
      frame: host.getBoundingClientRect(),
    });
  };

  const dataRowsOf = (id: string | null) =>
    [...(sectionElementOf(id)?.querySelectorAll<HTMLElement>('[data-set]') ?? [])].filter(
      (row) => !row.closest('[aria-hidden="true"]'),
    );

  const shownLocalRectOf = (element: Element) => {
    if (!isDrawn(element)) return null;
    const shown = shownRectOf(element as HTMLElement, host);

    return shown.right > shown.left && shown.bottom > shown.top ? localRectOf(element, shown) : null;
  };

  const openedElementsOf = ({ id, opened = [] }: MarkedComponent) => {
    const drawn = componentPlacesIn(page()).filter((place) => place.id === id);
    const places = templatePlacesIn(page());

    return drawn.flatMap(({ element }) => (opened.includes(places.get(element)?.place ?? '') ? [element] : []));
  };

  const shownComponentOf = (id: string | null, marked: MarkedComponent) => {
    const { id: component, places, opened } = marked;
    const section = sectionElementOf(id);
    const drawn = section ? componentPlacesIn(section).filter((place) => place.id === component) : [];
    const elements =
      id !== null && opened
        ? openedElementsOf(marked)
        : places.flatMap((at) => drawn.find((place) => place.at === at)?.element ?? []);

    for (const element of elements) {
      const rect = shownLocalRectOf(element);
      if (rect) return { element, rect };
    }

    return null;
  };

  return {
    shownLocalRectOf,
    localRectOf: (element: Element, shown?: ReturnType<typeof shownRectOf>) => localRectOf(element, shown),
    markedElementsOf: (id: string | null, component: MarkedComponent | null): Element[] => {
      if (id !== null && component?.opened) return openedElementsOf(component);
      const section = sectionElementOf(id);
      if (!section) return [];
      const marked = component
        ? componentPlacesIn(section)
            .filter((place) => place.id === component.id && component.places.includes(place.at))
            .map(({ element }) => element)
        : [section];

      return [...marked, ...dataRowsOf(id)];
    },
    sectionElementsOf,
    read: (): FreeSectionsRead | null => (isRead() ? freeSectionsOf(page()) : null),
    sectionIdAt: (point: { x: number; y: number }) => {
      const hit = shownSectionElementsOf().find((element) => rectHolds(element.getBoundingClientRect(), point));

      return hit ? freeSectionIdOf(hit) : null;
    },
    /** The component places under a canvas point, from the outermost in its section to the innermost. */
    componentPlacesAt: (point: { x: number; y: number }) => {
      const section = shownSectionElementsOf().find((element) => rectHolds(element.getBoundingClientRect(), point));
      const places = section ? componentPlacesIn(section).filter(({ element }) => isDrawn(element)) : [];
      const hit = innermostPartOf(
        places.map(({ element }, index) => ({ partId: `${index}`, rect: shownRectOf(element as HTMLElement) })),
        point,
      );
      const innermost = hit === null ? null : places[Number(hit)]?.element;

      return innermost
        ? places.filter(({ element }) => element.contains(innermost)).map(({ id, at }) => ({ id, at }))
        : [];
    },
    sectionRectOf: (id: string) =>
      shownSectionElementsOf()
        .filter((element) => freeSectionIdOf(element) === id)
        .map(seenSectionBoxOf),
    seenSectionBoxOf,
    sectionTopsOf: () =>
      Object.fromEntries(
        shownSectionElementsOf().map((element): [string, number] => [
          freeSectionIdOf(element) ?? '',
          element.getBoundingClientRect().top,
        ]),
      ),
    sectionEntriesOf: () =>
      shownSectionElementsOf().map((element): [string, HTMLElement] => [freeSectionIdOf(element) ?? '', element]),
    pinnedSectionsOf: () =>
      shownSectionElementsOf()
        .filter(isFixed)
        .map((element) => freeSectionIdOf(element) ?? ''),
    markedRectOf: (id: string | null): LocalRect | null => {
      const element = sectionElementOf(id);

      return element ? localRectOf(element) : null;
    },
    sectionElementOf,
    shownComponentOf,
    /** One block per data set around its visible rows, in the coordinates of `host`. */
    dataBlocksOf: (id: string | null) => {
      const blocks = new Map<string, { set: string; rect: LocalRect }>();
      for (const row of dataRowsOf(id)) {
        const set = row.dataset['set'];
        if (!set || !isDrawn(row)) continue;
        const shown = shownRectOf(row, host);
        const rect = shown.right > shown.left && shown.bottom > shown.top && localRectOf(row, shown);
        if (!rect) continue;
        const joined = blocks.get(set)?.rect ?? rect;
        const left = Math.min(joined.left, rect.left);
        const top = Math.min(joined.top, rect.top);
        const right = Math.max(joined.left + joined.width, rect.left + rect.width);
        const bottom = Math.max(joined.top + joined.height, rect.top + rect.height);
        blocks.set(set, { set, rect: { left, top, width: right - left, height: bottom - top } });
      }

      return [...blocks.values()];
    },
  };
};

const partHitsIn = (host: HTMLElement, selector: string) =>
  [...host.querySelectorAll<HTMLElement>(selector)].map((element) => ({ element, rect: shownRectOf(element) }));

/** The name of the SDK component a page writes directly under a canvas point, the innermost one. */
export const sdkNameAtIn = (host: HTMLElement, point: { x: number; y: number }) =>
  innermostPartOf(
    partHitsIn(host, '[data-part-id]').map(({ element, rect }) => ({ partId: element.dataset['sdk'] ?? '', rect })),
    point,
  ) || null;

export const drawingHeadingsAtIn = (host: HTMLElement, point: { x: number; y: number }) => {
  const cell = [...host.querySelectorAll<HTMLTableCellElement>('[data-drawing] :is(td, th)')].find((one) =>
    rectHolds(shownRectOf(one), point),
  );
  const stackedTitle =
    cell?.closest('table')?.hasAttribute('data-use-stacked') &&
    cell.querySelector(':scope > [data-use-cell-title]')?.textContent.trim();
  if (stackedTitle) return [stackedTitle];
  const row = cell?.closest('tr');
  const column = cell && cell.closest('table')?.rows[0]?.cells[cell.cellIndex];
  const headings = new Set([row?.querySelector('th[scope="row"]'), column?.matches('[scope="col"]') ? column : null]);

  return [...headings].flatMap((heading) => heading?.textContent?.trim() || []);
};

/** The rendered section under a canvas point, with its `data-name`. */
export const renderedSectionAt = (dom: ReturnType<typeof freeSectionDomOf>, point: { x: number; y: number }) => {
  const id = dom.sectionIdAt(point);

  return id ? (dom.read()?.sections.find((section) => section.id === id) ?? { id, name: id }) : null;
};
