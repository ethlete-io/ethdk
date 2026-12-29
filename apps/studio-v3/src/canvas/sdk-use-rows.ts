/* eslint-disable ethlete/no-dom-query -- Studio wrote this markup, no template of its own holds it */
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { AngularRenderer } from '@ethlete/core';
import { SOURCE_PLACE_ATTRIBUTE } from './source-mark.ts';

export const USE_WHEN_ATTRIBUTE = 'data-use-when';
export const USE_IDLE_ATTRIBUTE = 'data-use-idle';

const isOperable = (element: HTMLElement) =>
  element.tabIndex >= 0 && !element.matches(':disabled') && element.checkVisibility();

/** Marks each column of a table of uses in which no use has anything to operate. */
export const markIdleColumns = (host: HTMLElement, renderer: AngularRenderer) => {
  for (const table of host.querySelectorAll('[data-use-table]')) {
    const cells = [...table.querySelectorAll<HTMLElement>('[data-use-column]')];
    for (const id of new Set(cells.map(({ dataset }) => dataset['useColumn']))) {
      const column = cells.filter(({ dataset }) => dataset['useColumn'] === id);
      const uses = column.flatMap((cell) => [...cell.querySelectorAll(':scope > [data-use-cell]')]);
      if (uses.some((use) => !use.hasAttribute(USE_IDLE_ATTRIBUTE))) continue;
      for (const cell of column) renderer.setAttribute(cell, USE_IDLE_ATTRIBUTE, '');
    }
  }
};

export const operatedIn = (row: Element) => {
  const use = row.querySelector<HTMLElement>('[data-use]');
  if (!use || isOperable(use)) return use;
  const inside = [...use.querySelectorAll<HTMLElement>('*')].filter(isOperable);

  return inside.find((one) => !one.hasAttribute(SOURCE_PLACE_ATTRIBUTE)) ?? inside[0] ?? null;
};
