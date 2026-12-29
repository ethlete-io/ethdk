/* eslint-disable ethlete/no-dom-query -- the page is the agent's own markup; no Angular query sees it */
import { innermostPartOf, shownRectOf } from '../app/canvas-layout';
import { isDrawn } from './page-outline-dom';
import { SOURCE_PLACE_ATTRIBUTE, sourcePlaceOfText } from './source-mark';

export const sourceFileOf = (element: Element) =>
  sourcePlaceOfText(element.getAttribute(SOURCE_PLACE_ATTRIBUTE) ?? '')?.file ?? null;

export const pressedFileIn = (piece: HTMLElement, point: { x: number; y: number }) => {
  const inside = [...piece.querySelectorAll<HTMLElement>(`[${SOURCE_PLACE_ATTRIBUTE}]`)].filter(isDrawn);
  const hit = innermostPartOf(
    [piece, ...inside].map((element) => ({ partId: sourceFileOf(element) ?? '', rect: shownRectOf(element) })),
    point,
  );

  return hit || null;
};
