/* eslint-disable ethlete/no-dom-query -- a free page's sections are the agent's own markup; no Angular query sees its data-section elements */
import { signalElementMutations } from '@ethlete/core';
import { innermostPartOf, rectHolds, shownRectOf } from '../app/canvas-layout';
import { componentIdOf } from './page-outline-dom';
import { freeSectionIdOf, freeSectionsOf, FreeSectionsRead, LocalRect, outermostSectionsOf } from './free-page-frame';

const isShown = (element: HTMLElement) => element.getClientRects().length > 0;

const COMPONENT_HOST = /^studio-(element|component)-/u;

/** What a list belongs to: the row of an outer list or the component it is written in, so each gets its own. */
const listOwnerOf = (row: Element) => {
  let owner = row.parentElement;
  while (
    owner &&
    !owner.hasAttribute('data-set') &&
    !owner.getAttributeNames().some((name) => COMPONENT_HOST.test(name))
  )
    owner = owner.parentElement;

  return owner;
};

const isFixed = (element: Element) => getComputedStyle(element).position === 'fixed';

const SECTION_MUTATIONS: MutationObserverInit = {
  subtree: true,
  childList: true,
  attributes: true,
  attributeFilter: ['data-section', 'data-name', 'data-only'],
};

/** The section DOM of a free page under `host`, read while `enabled()` holds: the outermost `data-section` elements with a valid id, as rendered. A signal read of it updates when the section markup changes; call it in an injection context. */
export const freeSectionDomOf = (host: HTMLElement, enabled: () => boolean) => {
  const mutations = signalElementMutations(host, SECTION_MUTATIONS);
  const isRead = () => {
    mutations();

    return enabled();
  };
  const sectionElementsOf = () =>
    isRead() ? (outermostSectionsOf(host).filter((element) => freeSectionIdOf(element) !== null) as HTMLElement[]) : [];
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

  return {
    sectionElementsOf,
    read: (): FreeSectionsRead | null => (isRead() ? freeSectionsOf(host) : null),
    sectionIdAt: (point: { x: number; y: number }) => {
      const hit = shownSectionElementsOf().find((element) => rectHolds(element.getBoundingClientRect(), point));

      return hit ? freeSectionIdOf(hit) : null;
    },
    sectionRectOf: (id: string) =>
      shownSectionElementsOf()
        .filter((element) => freeSectionIdOf(element) === id)
        .map((element) => element.getBoundingClientRect()),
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
    /** The data blocks of a section, one per list around what its rows show, each with its rect in the coordinates of `host`. */
    dataBlocksOf: (id: string | null) => {
      const blocks = new Map<string, { set: string; rect: LocalRect }>();
      const owners: (Element | null)[] = [];
      for (const row of sectionElementOf(id)?.querySelectorAll<HTMLElement>('[data-set]') ?? []) {
        const shown = isShown(row) ? shownRectOf(row, host) : null;
        const rect = shown && shown.right > shown.left && shown.bottom > shown.top && localRectOf(row, shown);
        if (!rect) continue;
        const set = row.dataset['set'] ?? '';
        const owner = listOwnerOf(row);
        if (!owners.includes(owner)) owners.push(owner);
        const key = `${owners.indexOf(owner)} ${row.dataset['list']}`;
        const joined = blocks.get(key)?.rect ?? rect;
        const left = Math.min(joined.left, rect.left);
        const top = Math.min(joined.top, rect.top);
        const right = Math.max(joined.left + joined.width, rect.left + rect.width);
        const bottom = Math.max(joined.top + joined.height, rect.top + rect.height);
        blocks.set(key, { set, rect: { left, top, width: right - left, height: bottom - top } });
      }

      return [...blocks.values()];
    },
  };
};

const partHitsIn = (host: HTMLElement, selector: string) =>
  [...host.querySelectorAll<HTMLElement>(selector)].map((element) => ({ element, rect: shownRectOf(element) }));

/** The innermost part of the product's list under a canvas point under `host`: a button in a card beats the card. */
export const partIdAtIn = (host: HTMLElement, point: { x: number; y: number }) =>
  innermostPartOf(
    partHitsIn(host, '[data-part-id]:not([data-part-id=""])').map(({ element, rect }) => ({
      partId: element.dataset['partId'] ?? '',
      rect,
    })),
    point,
  );

/** The innermost component place under a canvas point under `host`, also one inside an SDK component. */
export const componentIdAtIn = (host: HTMLElement, point: { x: number; y: number }) =>
  innermostPartOf(
    [...host.querySelectorAll<HTMLElement>('*')].flatMap((element) => {
      const partId = componentIdOf(element);

      return partId ? [{ partId, rect: shownRectOf(element) }] : [];
    }),
    point,
  );

/** The name of the SDK component a page writes directly under a canvas point; `null` when a part of the product's list lies further in. */
export const sdkNameAtIn = (host: HTMLElement, point: { x: number; y: number }) =>
  innermostPartOf(
    partHitsIn(host, '[data-part-id]').map(({ element, rect }) => ({ partId: element.dataset['sdk'] ?? '', rect })),
    point,
  ) || null;

/** The rendered section under a canvas point, with its `data-name`. */
export const renderedSectionAt = (dom: ReturnType<typeof freeSectionDomOf>, point: { x: number; y: number }) => {
  const id = dom.sectionIdAt(point);

  return id ? (dom.read()?.sections.find((section) => section.id === id) ?? { id, name: id }) : null;
};
