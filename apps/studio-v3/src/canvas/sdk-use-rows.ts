/* eslint-disable ethlete/no-dom-query -- Studio wrote this markup, no template of its own holds it */
import { SOURCE_PLACE_ATTRIBUTE } from './source-mark.ts';

export const USE_WHEN_ATTRIBUTE = 'data-use-when';
export const USE_IDLE_ATTRIBUTE = 'data-use-idle';

const isOperable = (element: HTMLElement) =>
  element.tabIndex >= 0 && !element.matches(':disabled') && element.checkVisibility();

export const operatedIn = (row: Element) => {
  const use = row.querySelector<HTMLElement>('[data-use]');
  if (!use || isOperable(use)) return use;
  const inside = [...use.querySelectorAll<HTMLElement>('*')].filter(isOperable);

  return inside.find((one) => !one.hasAttribute(SOURCE_PLACE_ATTRIBUTE)) ?? inside[0] ?? null;
};
