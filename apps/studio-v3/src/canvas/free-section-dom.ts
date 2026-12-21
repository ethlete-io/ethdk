/* eslint-disable ethlete/no-dom-query -- a free page's sections are the agent's own markup; no Angular query sees its data-section elements */
import { AngularRenderer } from '@ethlete/core';
import { rectHolds } from '../app/canvas-layout';
import { freeSectionIdOf, LocalRect } from './free-page-frame';

const isShown = (element: HTMLElement) => element.getClientRects().length > 0;

const isFixed = (element: Element) => getComputedStyle(element).position === 'fixed';

/** The section DOM of a free page under `host`, limited to the section ids the page declares. */
export const freeSectionDomOf = (host: HTMLElement, sectionIds: () => readonly string[]) => {
  const declared = () => new Set(sectionIds());
  const sectionElementsOf = () => {
    const ids = declared();

    return [...host.querySelectorAll<HTMLElement>('[data-section]')].filter(
      (element) => ids.has(freeSectionIdOf(element) ?? '') && !element.parentElement?.closest('[data-section]'),
    );
  };
  const shownSectionElementsOf = () => sectionElementsOf().filter(isShown);

  return {
    sectionElementsOf,
    sectionIdAt: (point: { x: number; y: number }) => {
      const ids = declared();
      const hit = [...host.querySelectorAll<HTMLElement>('[data-section]')].find(
        (element) =>
          ids.has(freeSectionIdOf(element) ?? '') &&
          isShown(element) &&
          rectHolds(element.getBoundingClientRect(), point),
      );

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
    pinnedSectionsOf: () =>
      shownSectionElementsOf()
        .filter(isFixed)
        .map((element) => freeSectionIdOf(element) ?? ''),
    markedRectOf: (id: string | null): LocalRect | null => {
      const element = id ? shownSectionElementsOf().find((section) => freeSectionIdOf(section) === id) : null;
      if (!element) return null;
      const origin = host.getBoundingClientRect();
      const scale = host.offsetWidth ? origin.width / host.offsetWidth : 0;
      if (!scale) return null;
      const rect = element.getBoundingClientRect();

      return {
        left: (rect.left - origin.left) / scale,
        top: (rect.top - origin.top) / scale,
        width: rect.width / scale,
        height: rect.height / scale,
      };
    },
  };
};

/** Holds a link or form in a free page from navigating the canvas document; returns the listener teardown. */
export const holdFreePageNavigation = (host: HTMLElement, renderer: AngularRenderer) => [
  renderer.listen(host, 'click', (event) => {
    const target = event.target as Partial<Element> | null;
    if (target?.closest?.('a[href], form')) event.preventDefault();
  }),
  renderer.listen(host, 'submit', (event) => event.preventDefault()),
];
