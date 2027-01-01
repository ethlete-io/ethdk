/* eslint-disable ethlete/no-dom-query -- Studio wrote this markup, no template of its own holds it */
import { AngularRenderer } from '@ethlete/core';
import { LeavingRows } from '../app/studio-state';

const LEFT_ATTRIBUTE = 'data-use-left';
const ALSO_ATTRIBUTE = 'data-use-also';
const ROW_TITLE = '[data-use-row="rest"] > [data-use-title]';
const GRID_TITLES = {
  columns: 'th[data-use-column="rest"]',
  lines: '[data-use-line="rest"] > th',
};

/** Hides what looks like the row at rest in a drawing and adds its names to the title of that row, in a grid above the table. */
export const leaveOut = (
  drawing: HTMLElement,
  { leaving, renderer }: { leaving?: LeavingRows; renderer: AngularRenderer },
) => {
  const ids = new Set(leaving?.ids);
  for (const one of drawing.querySelectorAll<HTMLElement>('[data-use-row], [data-use-column], [data-use-line]')) {
    const { useRow, useColumn, useLine } = one.dataset;
    if (ids.has(useRow ?? useColumn ?? useLine ?? '')) renderer.setAttribute(one, LEFT_ATTRIBUTE, '');
    else renderer.removeAttribute(one, LEFT_ATTRIBUTE);
  }
  const cells = new Set(leaving?.cells);
  for (const use of drawing.querySelectorAll<HTMLElement>('[data-use-line] > td > :not([data-use-cell-title])')) {
    const line = use.closest<HTMLElement>('[data-use-line]')?.dataset['useLine'];
    if (cells.has(`${line} ${use.parentElement?.dataset['useColumn']}`)) renderer.setAttribute(use, LEFT_ATTRIBUTE, '');
    else renderer.removeAttribute(use, LEFT_ATTRIBUTE);
  }
  const setNames = (element: HTMLElement | null, names?: string) => {
    if (element && names) renderer.setAttribute(element, ALSO_ATTRIBUTE, names);
    else if (element) renderer.removeAttribute(element, ALSO_ATTRIBUTE);
  };
  setNames(drawing.querySelector(ROW_TITLE), leaving?.names.rows);
  const notes = (['columns', 'lines'] as const).flatMap((along) => {
    const title = drawing.querySelector(GRID_TITLES[along])?.textContent;
    const names = leaving?.names[along];

    return title && names ? [`${title} = ${names}`] : [];
  });
  setNames(drawing, [...notes, ...(leaving?.notes ?? [])].join('\n'));
};

/** Has the title of each row use the width of the row, also the room the row has at its sides for what opens there. */
export const widenTitles = (drawing: HTMLElement, renderer: AngularRenderer) => {
  for (const title of drawing.querySelectorAll<HTMLElement>('[data-use-row] > [data-use-title]')) {
    const row = title.parentElement;
    for (const side of ['left', 'right']) {
      const room = row?.style.getPropertyValue(`padding-${side}`);
      const margin = room ? `-${room}` : '';
      if (title.style.getPropertyValue(`margin-${side}`) !== margin)
        renderer.setCssProperty(title, `margin-${side}`, margin || null);
    }
  }
};
