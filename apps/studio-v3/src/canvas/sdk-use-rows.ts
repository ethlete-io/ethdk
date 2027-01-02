/* eslint-disable ethlete/no-dom-query -- Studio wrote this markup, no template of its own holds it */
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { AngularRenderer } from '@ethlete/core';
// eslint-disable-next-line ethlete/no-type-only-import -- node --test loads this file by type stripping
import type { PairRow, TriedPair } from '../app/studio-state';
import { FIT_PADDING } from '../app/canvas-layout.ts';
import { SOURCE_PLACE_ATTRIBUTE } from './source-mark.ts';
import { TITLE_SIZE_MIN, TITLE_SIZE_PROPERTY } from './table-title-size.ts';

export const USE_WHEN_ATTRIBUTE = 'data-use-when';
export const USE_IDLE_ATTRIBUTE = 'data-use-idle';
export const USE_TRIED_ATTRIBUTE = 'data-use-tried';

const TITLE_SIZE_ON_SCREEN = 14;
const ROOM_MIN = 320;
const READABLE_USE_SCALE = 0.5;
const STACKED_ATTRIBUTE = 'data-use-stacked';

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

export const pairsIn = (drawing: HTMLElement, pairs: readonly TriedPair[]) => {
  const line = drawing.querySelector('[data-use-line]');
  const slots = [...drawing.querySelectorAll<HTMLElement>('[data-use-row]'), ...(line?.children ?? [])];

  return new Map(
    pairs.flatMap((pair) => {
      const slot = slots.find(
        (one) => one.getAttribute('data-use-row') === pair.slot || one.getAttribute('data-use-column') === pair.slot,
      );
      const use =
        slot?.querySelector('[data-use]') ??
        (slot?.matches('td') ? slot.querySelector(':scope > :not([data-use-cell-title])') : null);

      return use ? [[use, pair] as const] : [];
    }),
  );
};

export const PAIR_ROWS = 'studioRows';

export const pairRowsIn = (drawing: HTMLElement, pairs: readonly PairRow[]) => {
  const rows = new Map(
    [...drawing.querySelectorAll<HTMLElement>('[data-use-row]')].map((row) => [row.dataset['useRow'], row]),
  );

  return new Map(
    pairs.flatMap((pair) => {
      const use = rows.get(pair.id)?.querySelector('[data-use]');

      return use ? [[use, pair] as const] : [];
    }),
  );
};

export const operatedIn = (row: Element) => {
  const use = row.querySelector<HTMLElement>('[data-use]');
  if (!use || isOperable(use)) return use;
  const inside = [...use.querySelectorAll<HTMLElement>('*')].filter(isOperable);

  return inside.find((one) => !one.hasAttribute(SOURCE_PLACE_ATTRIBUTE)) ?? inside[0] ?? null;
};

export const isAt = (element: Element, place: string) => {
  try {
    return element.matches(place);
  } catch {
    return false;
  }
};

/** The element of the use in `row` that a pointer changes: what a person operates in it, else the first at one of `places`. */
export const pointedIn = (row: Element, places: readonly string[]) => {
  const operated = operatedIn(row);
  const use = row.querySelector<HTMLElement>('[data-use]');
  if (!use || !places.length) return operated;
  const changing = [use, ...use.querySelectorAll<HTMLElement>('*')].filter(
    (one) => !one.closest(':disabled') && one.checkVisibility() && places.some((place) => isAt(one, place)),
  );

  return operated && changing.some((one) => one.contains(operated)) ? operated : (changing[0] ?? operated);
};

export const sizeTitles = (host: HTMLElement, renderer: AngularRenderer) => {
  const room = Math.max(ROOM_MIN, host.ownerDocument.documentElement.clientWidth - 2 * FIT_PADDING);
  const drawings = host.matches('[data-drawing]') ? [host] : host.querySelectorAll<HTMLElement>('[data-drawing]');
  for (const drawing of drawings) {
    if (!drawing.querySelector('[data-use-column], [data-use-row]')) continue;
    // Order: the size widens the drawing, so the width is read without it.
    renderer.setCssProperty(drawing, TITLE_SIZE_PROPERTY, null);
    const size = Math.round((TITLE_SIZE_ON_SCREEN * drawing.offsetWidth) / room);
    if (size > TITLE_SIZE_MIN) renderer.setCssProperty(drawing, TITLE_SIZE_PROPERTY, `${size}px`);
  }
};

export const stackableValueTablesIn = (drawing: HTMLElement) =>
  drawing.querySelectorAll<HTMLTableElement>(
    'table:has(> tr > td > [data-use-cell-title], > tbody > tr > td > [data-use-cell-title])',
  );

const measuredTables = new WeakMap<HTMLTableElement, string>();

const shownCellsIn = (table: HTMLTableElement) =>
  [...table.rows].flatMap((row) =>
    [...row.cells].filter(
      (cell) =>
        cell.matches(
          'td[data-use-column]:not([data-use-left], [data-use-idle], :has(> :is([data-use-idle], [data-use-left])))',
        ) &&
        cell.offsetWidth > 0 &&
        cell.lastElementChild?.checkVisibility(),
    ),
  );

const measureOf = (table: HTMLTableElement, room: number) =>
  [room, ...shownCellsIn(table).map((cell) => `${cell.dataset['useColumn']} ${cell.offsetWidth}`)].join('\n');

export const layOutValueTables = (
  drawing: HTMLElement,
  { renderer, isSizeDue = false }: { renderer: AngularRenderer; isSizeDue?: boolean },
) => {
  const room = drawing.ownerDocument.documentElement.clientWidth - 2 * FIT_PADDING;
  const tables = [...stackableValueTablesIn(drawing)];
  const isStacked = (table: HTMLTableElement) => table.hasAttribute(STACKED_ATTRIBUTE);
  const isLaidOut = room <= 0 || tables.every((table) => measuredTables.get(table) === measureOf(table, room));
  if (isLaidOut) {
    if (isSizeDue) sizeTitles(drawing, renderer);

    return tables.some(isStacked);
  }
  const previousTitleSize = drawing.style.getPropertyValue(TITLE_SIZE_PROPERTY);
  // Order: measure each grid at the base title size so stacked titles cannot feed back into the decision.
  if (previousTitleSize) renderer.setCssProperty(drawing, TITLE_SIZE_PROPERTY, null);
  let resizeTitles = false;
  for (const table of tables) {
    const wasStacked = isStacked(table);
    if (wasStacked) renderer.removeAttribute(table, STACKED_ATTRIBUTE);
    const columns = new Set(shownCellsIn(table).map((cell) => cell.dataset['useColumn']));
    const isTooWide = columns.size > 1 && table.offsetWidth * READABLE_USE_SCALE > room;
    if (isTooWide) renderer.setAttribute(table, STACKED_ATTRIBUTE, '');
    resizeTitles ||= isTooWide || wasStacked;
  }
  if (resizeTitles || isSizeDue) sizeTitles(drawing, renderer);
  else if (previousTitleSize) renderer.setCssProperty(drawing, TITLE_SIZE_PROPERTY, previousTitleSize);
  for (const table of tables) measuredTables.set(table, measureOf(table, room));

  return tables.some(isStacked);
};
