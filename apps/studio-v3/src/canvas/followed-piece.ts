import { SOURCE_TEXT_ATTRIBUTE } from '../app/source-text';
import { SOURCE_PLACE_ATTRIBUTE } from './source-mark';

export type FollowedPiece = {
  id: number;
  frameId: string;
  piece: Element;
  text: string;
  /** For a row its loop and the index it was dropped at; the template, and so `place` and `text`, stay as they are. */
  row: string;
  /** Its way in the page as it was let go: what finds it in a page drawn anew before `place` is known. */
  way: string;
  place: string | null;
  /** The mark of the source text after the move, once the shell was told the new place: `place` holds in that text only. */
  movedText: string | null;
};

export const wayInPage = (element: Element): string => {
  const { parentElement: parent } = element;

  return !parent || element.hasAttribute('data-design-host')
    ? ''
    : `${wayInPage(parent)}/${[...parent.children].indexOf(element)}`;
};

/** The moved piece as `root` draws it; null while it is not drawn, and undefined where the mark of the shell still fits. */
export const followedElementIn = (
  root: HTMLElement,
  { piece, text, row, way, place, movedText }: FollowedPiece,
): Element | null | undefined => {
  if (root.contains(piece)) return piece;
  // eslint-disable-next-line ethlete/no-dom-query -- the pieces are the agent's own markup; no Angular query sees them
  const drawn = [...root.querySelectorAll(`[${SOURCE_TEXT_ATTRIBUTE}]`)];
  const has = (mark: string) => drawn.some((one) => one.getAttribute(SOURCE_TEXT_ATTRIBUTE) === mark);
  if (!drawn.length || (!row && has(text)) || (movedText !== null && !has(movedText))) return undefined;

  const isRow = (one: Element) =>
    one.getAttribute('data-outline-loop') === row &&
    wayInPage(one) === way &&
    (place !== null || one.textContent === piece.textContent);
  const isIt = (one: Element) =>
    place === null
      ? one.textContent === piece.textContent && wayInPage(one) === way
      : one.getAttribute(SOURCE_PLACE_ATTRIBUTE) === place;

  return drawn.find(row ? isRow : isIt) ?? null;
};
